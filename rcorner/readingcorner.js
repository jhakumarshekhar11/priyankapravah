import { db, auth, collection, getDocs, query, orderBy, limit, startAfter, doc, getDoc, addDoc, serverTimestamp, onSnapshot } from '../firebaseconfig.js';

// Setup PDF.js Worker
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

let currentBook = null; 
let currentCommentBookId = null;
let commentsUnsubscribe = null;
let currentlyOpenBookId = null;
let lastFocusedBeforeModal = null;
let lastFocusedBeforeComments = null;
const publicationsCache = {}; // docId -> publication data, used by the text-poem reader

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function syncBodyScrollLock() {
    const anyModalOpen = ['book-modal', 'text-reader-modal', 'comments-modal']
        .some(id => document.getElementById(id)?.classList.contains('active'));
    document.body.style.overflow = anyModalOpen ? 'hidden' : '';
}

// --- PAGINATION STATE (for scroll-loading the library) ---
const PAGE_SIZE = 9;
let lastVisibleDoc = null;   // Firestore doc snapshot cursor for startAfter()
let isFetchingPage = false;  // guards against duplicate/overlapping fetches
let allBooksLoaded = false;  // true once a page comes back smaller than PAGE_SIZE
let scrollObserver = null;

// --- SETUP AUDIO FEEDBACK ---
const flipSound = new Audio('pgflip.mp3'); 
flipSound.volume = 0.4; 

// --- MASTER INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    setupLibraryGridDelegation();
    loadLibrary();
    setupModalControls();
    setupTextReaderControls();
    setupCommentControls();
    setupGlobalModalKeys();
});

// --- 1. FETCH & RENDER LIBRARY (now with scroll-based pagination) ---
async function loadLibrary() {
    const grid = document.getElementById('library-grid');

    // Reset pagination state in case loadLibrary() is ever called again
    lastVisibleDoc = null;
    allBooksLoaded = false;

    grid.innerHTML = `
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
        <div class="skeleton-card"></div>
    `;

    // Handle a deep link (?book=xyz) by fetching that specific document directly.
    const urlParams = new URLSearchParams(window.location.search);
    const sharedBookId = urlParams.get('book');
    if (sharedBookId) {
        openSharedBookById(sharedBookId);
    }

    try {
        const firstBatch = await fetchPublicationsPage();

        grid.innerHTML = '';

        if (firstBatch.empty) {
            grid.innerHTML = '<p style="text-align: center; grid-column: 1/-1;">No publications available yet. Check back soon!</p>';
            return;
        }

        renderBooks(firstBatch.docs);
        setupScrollObserver(grid);

    } catch (error) {
        console.error("Error loading library:", error);
        grid.innerHTML = '<p style="text-align: center; color: red; grid-column: 1/-1;">Error loading the library.</p>';
    }
}

// Fetches one page of publications, starting after lastVisibleDoc if set.
async function fetchPublicationsPage() {
    const q = lastVisibleDoc
        ? query(collection(db, "publications"), orderBy("uploadedAt", "desc"), startAfter(lastVisibleDoc), limit(PAGE_SIZE))
        : query(collection(db, "publications"), orderBy("uploadedAt", "desc"), limit(PAGE_SIZE));

    const snapshot = await getDocs(q);

    if (!snapshot.empty) {
        lastVisibleDoc = snapshot.docs[snapshot.docs.length - 1];
    }
    if (snapshot.size < PAGE_SIZE) {
        allBooksLoaded = true;
    }

    return snapshot;
}

// Renders a batch of publication docs into the grid.
function renderBooks(docSnaps) {
    const grid = document.getElementById('library-grid');

    docSnaps.forEach((docSnap) => {
        const data = docSnap.data();
        const docId = docSnap.id;
        publicationsCache[docId] = data;
        const isTextPoem = data.contentFormat === 'text';

        const rawTitle = data.title || "Untitled Publication";
        const safeTitle = escapeHtml(rawTitle);
        const typeText = escapeHtml(data.type ? data.type.charAt(0).toUpperCase() + data.type.slice(1) : "Publication");
        const dateText = escapeHtml(data.publishDate || "Unknown Date");
        const defaultBg = data.type === 'magazine'
            ? 'linear-gradient(135deg, var(--elegant-gold), var(--royal-purple))'
            : 'linear-gradient(135deg, var(--royal-purple), var(--soft-amethyst))';

        const coverStyle = data.coverImageUrl
            ? `background: url('${encodeURI(data.coverImageUrl)}') center/contain no-repeat; background-color: #f4f0f5;`
            : `background: ${defaultBg};`;

        const cardHtml = `
            <article class="library-card reveal delay-1 active">
                <div class="library-cover" style="${coverStyle}"></div>
                <div class="library-info">
                    <h3 class="library-title">${safeTitle}</h3>
                    <p class="library-date">Published: ${dateText}</p>
                    <p class="library-type">${typeText}${isTextPoem ? ' • ✍️ Written' : ''}</p>

                    <div style="display: flex; gap: 0.5rem; margin-top: 1rem;">
                        <button type="button" class="cta-button outline-cta full-width read-btn ripple-parent" style="flex: 1;" data-format="${isTextPoem ? 'text' : 'file'}" data-pdf="${escapeHtml(data.documentUrl || '')}" data-id="${escapeHtml(docId)}" aria-label="Read ${safeTitle}">Read</button>
                        <button type="button" class="cta-button outline-cta comment-btn ripple-parent" style="padding: 0.5rem 1rem;" data-id="${escapeHtml(docId)}" title="Comments" aria-label="Comments for ${safeTitle}">💬</button>
                        <button type="button" class="cta-button outline-cta share-btn ripple-parent" style="padding: 0.5rem 1rem;" data-id="${escapeHtml(docId)}" title="Share this book" aria-label="Share ${safeTitle}">🔗</button>
                    </div>
                </div>
            </article>
        `;
        grid.insertAdjacentHTML('beforeend', cardHtml);
    });
}

// Sets up the sentinel element + IntersectionObserver for scroll pagination.
function setupScrollObserver(grid) {
    let sentinel = document.getElementById('library-scroll-sentinel');
    if (!sentinel) {
        sentinel = document.createElement('div');
        sentinel.id = 'library-scroll-sentinel';
        sentinel.style.gridColumn = '1 / -1';
        sentinel.style.textAlign = 'center';
        sentinel.style.padding = '1.5rem 0';
        sentinel.style.minHeight = '1px';
        grid.insertAdjacentElement('afterend', sentinel);
    }

    if (scrollObserver) {
        scrollObserver.disconnect();
    }

    if (allBooksLoaded) {
        sentinel.innerHTML = '';
        return;
    }

    scrollObserver = new IntersectionObserver((entries) => {
        entries.forEach(async (entry) => {
            if (entry.isIntersecting) {
                await loadNextPage(sentinel);
            }
        });
    }, { rootMargin: '400px' });

    scrollObserver.observe(sentinel);
}

// Fetches and renders the next page when the sentinel scrolls into view.
async function loadNextPage(sentinel) {
    if (isFetchingPage || allBooksLoaded) return;
    isFetchingPage = true;
    sentinel.innerHTML = '<div class="skeleton-card" style="height: 120px; margin: 0 auto; max-width: 300px;"></div>';

    try {
        const nextBatch = await fetchPublicationsPage();
        if (!nextBatch.empty) {
            renderBooks(nextBatch.docs);
        }
    } catch (error) {
        console.error("Error loading more publications:", error);
        sentinel.innerHTML = '<p style="color: red;">Failed to load more publications.</p>';
        isFetchingPage = false;
        return;
    }

    isFetchingPage = false;

    if (allBooksLoaded) {
        if (scrollObserver) scrollObserver.disconnect();
        sentinel.innerHTML = '';
    } else {
        sentinel.innerHTML = '';
    }
}

// Fetches one specific publication directly by ID (for ?book= deep links).
async function openSharedBookById(bookId) {
    try {
        const docSnap = await getDoc(doc(db, "publications", bookId));
        if (!docSnap.exists()) return;

        const data = docSnap.data();
        publicationsCache[bookId] = data;
        const isTextPoem = data.contentFormat === 'text';

        setTimeout(() => {
            if (isTextPoem) {
                openTextReader(data.poemText, data.title, bookId);
            } else {
                openBookViewer(data.documentUrl, bookId);
            }
        }, 500);
    } catch (error) {
        console.error("Error opening shared book:", error);
    }
}

// Event delegation for Read/Share buttons
function setupLibraryGridDelegation() {
    const grid = document.getElementById('library-grid');

    grid.addEventListener('click', (e) => {
        const readBtn = e.target.closest('.read-btn');
        if (readBtn) {
            lastFocusedBeforeModal = readBtn;
            const bookId = readBtn.getAttribute('data-id');
            const format = readBtn.getAttribute('data-format');

            if (format === 'text') {
                const data = publicationsCache[bookId];
                openTextReader(data ? data.poemText : '', data ? data.title : 'Poem', bookId);
            } else {
                const pdfUrl = readBtn.getAttribute('data-pdf');
                openBookViewer(pdfUrl, bookId);
            }
            return;
        }

        const shareBtn = e.target.closest('.share-btn');
        if (shareBtn) {
            handleShareClick(shareBtn, shareBtn.getAttribute('data-id'));
        }
    });
}

async function handleShareClick(btnEl, bookId) {
    const shareUrl = `${window.location.origin}${window.location.pathname}?book=${encodeURIComponent(bookId)}`;

    if (navigator.share) {
        try {
            await navigator.share({
                title: 'Priyanka Pravah',
                text: 'Read this publication on Priyanka Pravah!',
                url: shareUrl
            });
            return;
        } catch (err) {
            if (err && err.name === 'AbortError') return;
        }
    }

    try {
        await navigator.clipboard.writeText(shareUrl);
        const originalText = btnEl.innerText;
        btnEl.innerText = "✓ Copied";
        setTimeout(() => { btnEl.innerText = originalText; }, 2000);
    } catch (err) {
        window.prompt("Copy this link to share:", shareUrl);
    }
}

// --- 2. THE 3D BOOK VIEWER LOGIC (WITH LAZY LOADING) ---
async function openBookViewer(pdfUrl, bookId) {
    currentlyOpenBookId = bookId;
    const modal = document.getElementById('book-modal');
    const loadingScreen = document.getElementById('book-loading');
    const controls = document.getElementById('book-controls');
    const flipbookWrapper = document.querySelector('.flipbook-container');

    modal.classList.add('active');
    syncBodyScrollLock();

    const url = new URL(window.location);
    url.searchParams.set('book', bookId);
    window.history.replaceState({}, '', url);

    flipbookWrapper.innerHTML = '<div id="flipbook"></div>';
    const flipbookContainer = document.getElementById('flipbook');

    controls.style.display = 'none';
    loadingScreen.style.display = 'block';
    loadingScreen.innerHTML = `
        <div class="spinner"></div>
        <p>Binding pages... please wait.</p>
    `;

    try {
        const loadingTask = pdfjsLib.getDocument(pdfUrl);
        const pdf = await loadingTask.promise;
        const totalPages = pdf.numPages;

        const renderedPages = new Set();
        const page1 = await pdf.getPage(1);
        const viewport1 = page1.getViewport({ scale: 1.5 });
        const baseWidth = viewport1.width;
        const baseHeight = viewport1.height;

        for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
            const pageDiv = document.createElement('div');
            pageDiv.className = 'page';
            pageDiv.style.backgroundColor = '#fcfcfc';

            const loader = document.createElement('div');
            loader.className = 'lazy-loader';
            loader.innerText = 'Loading...';

            const canvas = document.createElement('canvas');
            canvas.className = `canvas-page-${pageNum}`;
            canvas.height = baseHeight;
            canvas.width = baseWidth;

            pageDiv.appendChild(loader);
            pageDiv.appendChild(canvas);
            flipbookContainer.appendChild(pageDiv);
        }

        if (totalPages % 2 !== 0) {
            const blankPage = document.createElement('div');
            blankPage.className = 'page';
            blankPage.style.backgroundColor = '#fcfcfc';
            flipbookContainer.appendChild(blankPage);
        }

        loadingScreen.style.display = 'none';
        controls.style.display = 'flex';
        document.getElementById('page-counter').innerText = `Page 1 of ${totalPages}`;

        const availH = Math.max(360, Math.min(820, window.innerHeight - 150));
        const availW = Math.min(960, Math.floor(window.innerWidth * 0.9), Math.floor((availH * 4) / 3));
        flipbookContainer.style.maxWidth = `${availW}px`;
        flipbookContainer.style.height = `${availH}px`;

        currentBook = new St.PageFlip(flipbookContainer, {
            width: 400,
            height: 600,
            size: "stretch",
            minWidth: 280,
            maxWidth: availW,
            minHeight: 380,
            maxHeight: availH,
            showCover: true,
            maxShadowOpacity: 0.5,
            showPageCorners: true,
            disableFlipByClick: false
        });

        currentBook.loadFromHTML(flipbookContainer.querySelectorAll('.page'));

        async function renderLazyPages(currentIndex) {
            const startPage = Math.max(1, currentIndex - 1);
            const endPage = Math.min(totalPages, currentIndex + 4);

            for (let i = startPage; i <= endPage; i++) {
                if (renderedPages.has(i)) continue;
                renderedPages.add(i);

                try {
                    const page = await pdf.getPage(i);
                    const viewport = page.getViewport({ scale: 1.5 });
                    const canvas = flipbookContainer.querySelector(`.canvas-page-${i}`);
                    if (!canvas) continue;

                    const ctx = canvas.getContext('2d');
                    canvas.height = viewport.height;
                    canvas.width = viewport.width;

                    await page.render({ canvasContext: ctx, viewport: viewport }).promise;

                    const loader = canvas.parentElement.querySelector('.lazy-loader');
                    if (loader) loader.style.display = 'none';

                } catch (err) {
                    console.error(`Failed to load page ${i}`, err);
                    renderedPages.delete(i);
                }
            }
        }

        renderLazyPages(0);

        currentBook.on('flip', (e) => {
            const pageIndex = Math.min(totalPages, e.data + 1);
            document.getElementById('page-counter').innerText = `Page ${pageIndex} of ${totalPages}`;
            flipSound.currentTime = 0;
            flipSound.play().catch(() => {});
            renderLazyPages(e.data);
        });

        document.getElementById('close-book').focus();

    } catch (error) {
        console.error("Error generating book:", error);
        loadingScreen.innerHTML = '<p style="color: #ff4d4d;">Failed to load the document. It might be corrupted or blocking access.</p>';
    }
}

function closeBookViewer() {
    const modal = document.getElementById('book-modal');
    const flipbookWrapper = document.querySelector('.flipbook-container');
    if (!modal || !modal.classList.contains('active')) return;

    modal.classList.remove('active');
    syncBodyScrollLock();

    if (currentBook) {
        currentBook.destroy();
        currentBook = null;
    }

    flipbookWrapper.innerHTML = '';
    flipbookWrapper.style.maxWidth = '';
    flipbookWrapper.style.height = '';

    document.getElementById('book-loading').innerHTML = `
        <div class="spinner"></div>
        <p>Binding pages... please wait.</p>
    `;
    document.getElementById('page-counter').innerText = `Page 1`;

    const url = new URL(window.location);
    url.searchParams.delete('book');
    window.history.replaceState({}, '', url);

    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
        lastFocusedBeforeModal.focus();
        lastFocusedBeforeModal = null;
    }
}

// --- 2b. PLAIN TEXT POEM READER (for poems written directly, no PDF) ---
function openTextReader(text, title, bookId) {
    currentlyOpenBookId = bookId;
    const modal = document.getElementById('text-reader-modal');
    const titleEl = document.getElementById('text-reader-title');
    const bodyEl = document.getElementById('text-reader-body');

    titleEl.innerText = title || 'Poem';
    bodyEl.innerText = text || '';
    bodyEl.scrollTop = 0;

    modal.classList.add('active');
    syncBodyScrollLock();

    const url = new URL(window.location);
    url.searchParams.set('book', bookId);
    window.history.replaceState({}, '', url);

    document.getElementById('close-text-reader').focus();
}

function closeTextReader() {
    const modal = document.getElementById('text-reader-modal');
    if (!modal || !modal.classList.contains('active')) return;

    modal.classList.remove('active');
    syncBodyScrollLock();

    const url = new URL(window.location);
    url.searchParams.delete('book');
    window.history.replaceState({}, '', url);

    if (lastFocusedBeforeModal && typeof lastFocusedBeforeModal.focus === 'function') {
        lastFocusedBeforeModal.focus();
        lastFocusedBeforeModal = null;
    }
}

function setupTextReaderControls() {
    const modal = document.getElementById('text-reader-modal');

    document.getElementById('close-text-reader').addEventListener('click', closeTextReader);

    // Clicking dark backdrop closes modal
    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeTextReader();
    });

    document.getElementById('text-reader-comment-btn').addEventListener('click', (e) => {
        if (currentlyOpenBookId) {
            lastFocusedBeforeComments = e.currentTarget;
            currentCommentBookId = currentlyOpenBookId;
            openCommentsModal(currentlyOpenBookId);
        }
    });

    document.getElementById('text-reader-share-btn').addEventListener('click', async () => {
        if (!currentlyOpenBookId) return;
        const btn = document.getElementById('text-reader-share-btn');
        await handleShareClick(btn, currentlyOpenBookId);
    });
}

// --- 3. MODAL CONTROLS (Close, Next, Prev) ---
function setupModalControls() {
    const modal = document.getElementById('book-modal');

    document.getElementById('close-book').addEventListener('click', closeBookViewer);

    // Clicking outside the flipbook and controls closes the viewer
    modal.addEventListener('click', (e) => {
        if (e.target === modal || e.target.classList.contains('flipbook-container')) {
            closeBookViewer();
        }
    });

    document.getElementById('next-page').addEventListener('click', () => {
        if (currentBook) currentBook.flipNext();
    });

    document.getElementById('prev-page').addEventListener('click', () => {
        if (currentBook) currentBook.flipPrev();
    });

    document.getElementById('in-book-comment-btn').addEventListener('click', (e) => {
        if (currentlyOpenBookId) {
            lastFocusedBeforeComments = e.currentTarget;
            currentCommentBookId = currentlyOpenBookId;
            openCommentsModal(currentlyOpenBookId);
        } else {
            console.error("No book ID found to comment on!");
        }
    });
}

function setupGlobalModalKeys() {
    document.addEventListener('keydown', (e) => {
        const commentsModal = document.getElementById('comments-modal');
        const textModal = document.getElementById('text-reader-modal');
        const bookModal = document.getElementById('book-modal');

        if (e.key === 'Escape') {
            if (commentsModal?.classList.contains('active')) {
                closeCommentsModal();
                return;
            }
            if (textModal?.classList.contains('active')) {
                closeTextReader();
                return;
            }
            if (bookModal?.classList.contains('active')) {
                closeBookViewer();
                return;
            }
        }

        if (bookModal?.classList.contains('active') && !commentsModal?.classList.contains('active')) {
            if (e.key === 'ArrowRight' && currentBook) {
                currentBook.flipNext();
            } else if (e.key === 'ArrowLeft' && currentBook) {
                currentBook.flipPrev();
            }
        }
    });
}

// =========================================
// COMMENTS SYSTEM
// =========================================
function closeCommentsModal() {
    const modal = document.getElementById('comments-modal');
    if (!modal || !modal.classList.contains('active')) return;
    modal.classList.remove('active');
    syncBodyScrollLock();
    if (commentsUnsubscribe) {
        commentsUnsubscribe();
        commentsUnsubscribe = null;
    }
    if (lastFocusedBeforeComments && typeof lastFocusedBeforeComments.focus === 'function') {
        lastFocusedBeforeComments.focus();
        lastFocusedBeforeComments = null;
    }
}

function setupCommentControls() {
    const modal = document.getElementById('comments-modal');

    document.getElementById('library-grid').addEventListener('click', (e) => {
        const commentBtn = e.target.closest('.comment-btn');
        if (commentBtn) {
            lastFocusedBeforeComments = commentBtn;
            currentCommentBookId = commentBtn.getAttribute('data-id');
            openCommentsModal(currentCommentBookId);
        }
    });

    document.getElementById('close-comments').addEventListener('click', closeCommentsModal);

    modal.addEventListener('click', (e) => {
        if (e.target === modal) closeCommentsModal();
    });

    document.getElementById('submit-comment').addEventListener('click', async () => {
        const textInput = document.getElementById('comment-text');
        const text = textInput.value.trim();

        if (!text || !currentCommentBookId) return;

        let authorName = "Guest";
        if (auth && auth.currentUser) {
            authorName = auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || "Reader";
        }

        const submitBtn = document.getElementById('submit-comment');
        submitBtn.innerText = '...';
        submitBtn.disabled = true;

        try {
            await addDoc(collection(db, `publications/${currentCommentBookId}/comments`), {
                text: text,
                author: authorName,
                timestamp: serverTimestamp()
            });
            textInput.value = '';
        } catch (error) {
            console.error("Error posting comment:", error);
            alert("Failed to post comment. Check your connection.");
        } finally {
            submitBtn.innerText = 'Post';
            submitBtn.disabled = false;
        }
    });
}

function syncCommentsAuthHint() {
    const hint = document.getElementById('comments-auth-hint');
    if (!hint) return;
    if (auth && auth.currentUser) {
        const displayName = escapeHtml(auth.currentUser.displayName || auth.currentUser.email?.split('@')[0] || 'Reader');
        hint.innerHTML = `<span>Posting as <strong>${displayName}</strong></span>`;
    } else {
        hint.innerHTML = `<span>Posting as Guest</span><a href="/login/" id="comments-signin-link">Sign in to post with your name</a>`;
        const link = document.getElementById('comments-signin-link');
        if (link) {
            link.addEventListener('click', () => {
                sessionStorage.setItem('intendedPath', window.location.pathname + window.location.search);
            });
        }
    }
}

// Fetch and display comments in real-time
function openCommentsModal(bookId) {
    const modal = document.getElementById('comments-modal');
    const list = document.getElementById('comments-list');

    if (commentsUnsubscribe) {
        commentsUnsubscribe();
        commentsUnsubscribe = null;
    }

    syncCommentsAuthHint();
    modal.classList.add('active');
    syncBodyScrollLock();
    list.innerHTML = '<p style="text-align:center; color:#888;">Loading people\'s thoughts...</p>';

    const commentsRef = collection(db, `publications/${bookId}/comments`);
    const q = query(commentsRef, orderBy('timestamp', 'asc'));

    commentsUnsubscribe = onSnapshot(q, (snapshot) => {
        list.innerHTML = '';

        if (snapshot.empty) {
            list.innerHTML = '<p style="text-align:center; color:#888; margin-top:2rem;">Be the first to share your experience!</p>';
            return;
        }

        snapshot.forEach((docSnap) => {
            const data = docSnap.data();

            let timeString = "Just now";
            if (data.timestamp) {
                const date = data.timestamp.toDate();
                timeString = date.toLocaleDateString() + ' at ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
            }

            const commentHtml = `
                <div class="comment-item">
                    <div class="comment-author">${escapeHtml(data.author || 'Reader')}</div>
                    <span class="comment-date">${escapeHtml(timeString)}</span>
                    <div class="comment-body">${escapeHtml(data.text || '')}</div>
                </div>
            `;
            list.insertAdjacentHTML('beforeend', commentHtml);
        });

        list.scrollTop = list.scrollHeight;
    });

    document.getElementById('comment-text')?.focus();
}
