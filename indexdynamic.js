// index-dynamic.js
import { db, collection, getDocs, query, orderBy, limit } from './firebaseconfig.js';

document.addEventListener('DOMContentLoaded', () => {
    loadHomePageData();
});

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

async function loadHomePageData() {
    const marqueeContainer = document.getElementById('dynamic-marquee');
    const latestReleaseContainer = document.getElementById('latest-release-container');

    // 1. INJECT SKELETONS INSTANTLY
    // The browser paints these gray boxes immediately while waiting for Firebase.
    if (marqueeContainer) {
        marqueeContainer.innerHTML = `
            <div class="pub-card skeleton-card" style="height: 300px; margin: 0 1rem;"></div>
            <div class="pub-card skeleton-card" style="height: 300px; margin: 0 1rem;"></div>
            <div class="pub-card skeleton-card" style="height: 300px; margin: 0 1rem;"></div>
            <div class="pub-card skeleton-card" style="height: 300px; margin: 0 1rem;"></div>
        `;
    }
    
    if (latestReleaseContainer) {
        latestReleaseContainer.innerHTML = `
            <h2 class="section-heading left-align">Latest Release</h2>
            <div class="skeleton-card" style="max-width: 100%; height: 400px;"></div>
        `;
    }

    try {
        // 2. FETCH DATA
        // Fetch only the 10 most recent publications
        const q = query(collection(db, "publications"), orderBy("uploadedAt", "desc"), limit(10));
        const querySnapshot = await getDocs(q);

        // 3. HANDLE EMPTY STATE
        // Overwrite the skeletons with "Coming soon" text if the database is empty
        if (querySnapshot.empty) {
            if (marqueeContainer) {
                marqueeContainer.innerHTML = '<p style="text-align:center; width:100%;">No publications available yet.</p>';
            }
            if (latestReleaseContainer) {
                latestReleaseContainer.innerHTML = `
                    <h2 class="section-heading left-align">Latest Release</h2>
                    <p>Coming soon!</p>
                `;
            }
            return;
        }

        // 4. RENDER REAL DATA
        const publications = [];
        querySnapshot.forEach(docSnap => publications.push({ id: docSnap.id, ...docSnap.data() }));

        // The very first item in the array is the newest one!
        // These functions will automatically overwrite the skeleton HTML with the real books.
        renderLatestRelease(publications[0]);
        renderMarquee(publications);

    } catch (error) {
        console.error("Error loading home page data:", error);
        if (marqueeContainer) {
            marqueeContainer.innerHTML = '<p style="text-align:center; width:100%; color: red;">Failed to load library.</p>';
        }
    }
}

function renderLatestRelease(latestPub) {
    const container = document.getElementById('latest-release-container');
    if (!container) return;

    const dateText = escapeHtml(latestPub.publishDate || "Recently Published");
    const descText = escapeHtml(latestPub.description || "Dive into this beautiful collection of poetry in the Reading Corner.");
    const titleText = escapeHtml(latestPub.title || "Untitled Publication");
    const readLink = `/rcorner/index.html?book=${encodeURIComponent(latestPub.id)}`;

    // Using 'contain' here to fix the zoom issue on the homepage too!
    const bgStyle = latestPub.coverImageUrl 
        ? `background: url('${encodeURI(latestPub.coverImageUrl)}') center/contain no-repeat; background-color: #f4f0f5;` 
        : `background: linear-gradient(45deg, var(--berry-magenta), var(--royal-purple));`;

    container.innerHTML = `
        <h2 class="section-heading left-align">Latest Release</h2>
        <div class="recent-card">
            <div class="recent-cover" style="${bgStyle}"></div>
            <div class="recent-details">
                <h3>${titleText}</h3>
                <p class="pub-date">Published: ${dateText}</p>
                <p class="pub-desc">${descText}</p>
                <a href="${readLink}" class="cta-button outline-cta">Read Now</a>
            </div>
        </div>
    `;
}

function renderMarquee(pubs) {
    const track = document.getElementById('dynamic-marquee');
    if (!track) return;
    track.innerHTML = ''; 

    // MARQUEE MAGIC: If there are only 1 or 2 books, duplicate until we fill the viewport smoothly.
    let displayPubs = [...pubs];
    while (displayPubs.length < 6 && displayPubs.length > 0) {
        displayPubs = displayPubs.concat(pubs); 
    }

    const buildCards = (isDuplicate) => displayPubs.map(pub => {
        const titleText = escapeHtml(pub.title || 'Untitled');
        const href = `/rcorner/index.html?book=${encodeURIComponent(pub.id)}`;
        const bgStyle = pub.coverImageUrl 
            ? `background: url('${encodeURI(pub.coverImageUrl)}') center/contain no-repeat; background-color: #f4f0f5;` 
            : `background: linear-gradient(135deg, var(--soft-amethyst), var(--royal-purple));`;
        const a11yAttrs = isDuplicate ? ' tabindex="-1" aria-hidden="true"' : '';

        return `
        <a href="${href}" class="pub-card"${a11yAttrs}>
            <div class="pub-cover" style="${bgStyle}"></div>
            <h3>${titleText}</h3>
        </a>`;
    }).join('');

    // Two identical copies inside a max-content flex track allow seamless -50% CSS translation
    track.innerHTML = buildCards(false) + buildCards(true);
    track.style.width = '';
    track.style.animationDuration = `${Math.max(20, displayPubs.length * 4)}s`;
}