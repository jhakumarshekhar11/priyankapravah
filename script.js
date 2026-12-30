// script.js
document.addEventListener("DOMContentLoaded", () => {
    // 1. Reveal on Scroll Logic
    const reveals = document.querySelectorAll('.reveal');

    const revealOptions = {
        threshold: 0.15, // Triggers when 15% of the element is visible
        rootMargin: "0px 0px -50px 0px" 
    };

    const revealOnScroll = new IntersectionObserver(function(entries, observer) {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('active');
            // Optional: Stop observing once revealed to keep it visible
            observer.unobserve(entry.target);
        });
    }, revealOptions);

    reveals.forEach(reveal => {
        revealOnScroll.observe(reveal);
    });

    // --- Hero Background Slider Logic ---
    const slides = document.querySelectorAll('.hero-slider .slide');
    let currentSlide = 0;
    const slideInterval = 3000; // 3000 milliseconds = 3 seconds

    if (slides.length > 0) {
        // Run this code continuously every 3 seconds
        setInterval(() => {
            // Remove 'active' from the current slide
            slides[currentSlide].classList.remove('active');
            
            // Move to the next slide (and loop back to 0 if at the end)
            currentSlide = (currentSlide + 1) % slides.length;
            
            // Add 'active' to the new slide
            slides[currentSlide].classList.add('active');
        }, slideInterval);
    }

    // --- TACTILE RIPPLE EFFECT (delegated so dynamically rendered cards also work) ---
    function createRipple(event, targetEl) {
        const element = targetEl || event.currentTarget;
        if (!element) return;
        element.classList.add('ripple-parent');
        const circle = document.createElement("span");

        const diameter = Math.max(element.clientWidth, element.clientHeight);
        const radius = diameter / 2;
        const rect = element.getBoundingClientRect();

        const clientX = event.clientX !== undefined ? event.clientX : (event.touches && event.touches[0] ? event.touches[0].clientX : rect.left + radius);
        const clientY = event.clientY !== undefined ? event.clientY : (event.touches && event.touches[0] ? event.touches[0].clientY : rect.top + radius);

        circle.style.width = circle.style.height = `${diameter}px`;
        circle.style.left = `${clientX - rect.left - radius}px`;
        circle.style.top = `${clientY - rect.top - radius}px`;
        circle.classList.add("ripple");

        const existingRipple = element.querySelector(".ripple");
        if (existingRipple) {
            existingRipple.remove();
        }

        element.appendChild(circle);
        setTimeout(() => circle.remove(), 600);
    }

    const rippleSelector = '.cta-button, .library-card, .nav-links a, .beta-ui-toggle';
    document.addEventListener('mousedown', (e) => {
        const target = e.target.closest(rippleSelector);
        if (target) createRipple(e, target);
    });
    document.addEventListener('touchstart', (e) => {
        const target = e.target.closest(rippleSelector);
        if (target) createRipple(e, target);
    }, { passive: true });

    // --- ACCESSIBLE MOBILE NAVIGATION DRAWER ---
    initMobileNavMenu();

    // --- GLACIER HORIZON BETA UI SWITCHER & LIVING BACKDROP ---
    initBetaUiExperience();
});

function initMobileNavMenu() {
    const navbar = document.querySelector('.navbar');
    const toggleBtn = document.querySelector('.nav-toggle-label');
    const navLinks = document.querySelector('.nav-links');
    if (!navbar || !toggleBtn || !navLinks) return;

    function setOpen(open) {
        navbar.classList.toggle('menu-open', open);
        toggleBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }

    toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = navbar.classList.contains('menu-open');
        setOpen(!isOpen);
    });

    navLinks.addEventListener('click', (e) => {
        if (e.target.closest('a')) {
            setOpen(false);
        }
    });

    document.addEventListener('click', (e) => {
        if (navbar.classList.contains('menu-open') && !navbar.contains(e.target)) {
            setOpen(false);
        }
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && navbar.classList.contains('menu-open')) {
            setOpen(false);
            toggleBtn.focus();
        }
    });
}

function initBetaUiExperience(createRipple) {
    const STORAGE_KEY = 'pp_ui_theme';
    const root = document.documentElement;
    const isBetaActive = () => root.getAttribute('data-ui') === 'beta';

    function showUiToast(message) {
        let container = document.getElementById('toast-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'toast-container';
            document.body.appendChild(container);
        }
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerText = message;
        container.appendChild(toast);
        setTimeout(() => toast.classList.add('show'), 10);
        setTimeout(() => {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 300);
        }, 2800);
    }

    function ensureBackdrop() {
        let backdrop = document.getElementById('glacier-backdrop');
        if (backdrop) return backdrop;

        backdrop = document.createElement('div');
        backdrop.id = 'glacier-backdrop';
        backdrop.className = 'glacier-backdrop';
        backdrop.setAttribute('aria-hidden', 'true');
        backdrop.innerHTML = `
            <div class="glacier-silk"></div>
            <div class="glacier-orb orb-1"></div>
            <div class="glacier-orb orb-2"></div>
            <div class="glacier-orb orb-3"></div>
            <div class="glacier-orbit orbit-a"></div>
            <div class="glacier-orbit orbit-b"></div>
            <svg class="glacier-waves" viewBox="0 0 1440 900" preserveAspectRatio="none">
                <defs>
                    <linearGradient id="ghWaveMint" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stop-color="#2EE6C5" stop-opacity="0" />
                        <stop offset="38%" stop-color="#2EE6C5" stop-opacity="0.72" />
                        <stop offset="72%" stop-color="#60A5FA" stop-opacity="0.58" />
                        <stop offset="100%" stop-color="#FDBA74" stop-opacity="0" />
                    </linearGradient>
                    <linearGradient id="ghWavePeach" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stop-color="#60A5FA" stop-opacity="0" />
                        <stop offset="45%" stop-color="#FDBA74" stop-opacity="0.52" />
                        <stop offset="80%" stop-color="#2EE6C5" stop-opacity="0.45" />
                        <stop offset="100%" stop-color="#60A5FA" stop-opacity="0" />
                    </linearGradient>
                </defs>
                <path class="glacier-wave-path w1" stroke="url(#ghWaveMint)" d="M-60,520 C240,390 480,630 780,480 C1080,330 1240,560 1500,430" />
                <path class="glacier-wave-path w2" stroke="url(#ghWavePeach)" d="M-60,600 C290,710 560,420 880,560 C1140,670 1280,470 1500,530" />
                <path class="glacier-wave-path w3" stroke="url(#ghWaveMint)" d="M-60,310 C220,420 510,220 820,330 C1110,430 1270,250 1500,300" />
                <path class="glacier-wave-path w4" stroke="url(#ghWavePeach)" d="M-60,740 C310,640 620,820 940,700 C1190,610 1320,760 1500,690" />
            </svg>
            <div class="glacier-motes">
                <span class="glacier-mote" style="width:4px;height:4px;left:10%;bottom:8%;animation-delay:-1s;animation-duration:11s;"></span>
                <span class="glacier-mote ice" style="width:5px;height:5px;left:22%;bottom:14%;animation-delay:-4s;animation-duration:14s;"></span>
                <span class="glacier-mote peach" style="width:4px;height:4px;left:34%;bottom:6%;animation-delay:-7s;animation-duration:13s;"></span>
                <span class="glacier-mote" style="width:6px;height:6px;left:46%;bottom:12%;animation-delay:-2.5s;animation-duration:15s;"></span>
                <span class="glacier-mote ice" style="width:4px;height:4px;left:58%;bottom:9%;animation-delay:-9s;animation-duration:12s;"></span>
                <span class="glacier-mote" style="width:5px;height:5px;left:69%;bottom:16%;animation-delay:-5.5s;animation-duration:16s;"></span>
                <span class="glacier-mote peach" style="width:4px;height:4px;left:79%;bottom:11%;animation-delay:-3s;animation-duration:13.5s;"></span>
                <span class="glacier-mote ice" style="width:5px;height:5px;left:89%;bottom:15%;animation-delay:-8s;animation-duration:14.5s;"></span>
            </div>
            <div class="glacier-cursor-glow"></div>
        `;
        document.body.prepend(backdrop);
        return backdrop;
    }

    function injectSwitcherButton() {
        const navContainer = document.querySelector('.navbar .nav-container');
        if (!navContainer || document.getElementById('ui-beta-toggle')) return null;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'ui-beta-toggle';
        btn.className = 'beta-ui-toggle ripple-parent';
        btn.innerHTML = `
            <span class="beta-dot" aria-hidden="true"></span>
            <span class="beta-label-full"></span>
            <span class="beta-label-short"></span>
        `;

        // Append after .nav-links and .nav-toggle-label; CSS order places it cleanly on mobile & desktop
        navContainer.appendChild(btn);

        if (typeof createRipple === 'function') {
            btn.addEventListener('mousedown', createRipple);
            btn.addEventListener('touchstart', createRipple, { passive: true });
        }

        return btn;
    }

    const switchBtn = injectSwitcherButton();

    function syncButtonState() {
        if (!switchBtn) return;
        const beta = isBetaActive();
        const fullLabel = switchBtn.querySelector('.beta-label-full');
        const shortLabel = switchBtn.querySelector('.beta-label-short');

        switchBtn.setAttribute('aria-pressed', beta ? 'true' : 'false');
        switchBtn.title = beta
            ? 'Currently using Glacier Horizon Beta UI — click to return to Classic UI'
            : 'Switch to Glacier Horizon Beta UI';

        if (fullLabel) {
            fullLabel.textContent = beta ? 'Glacier Beta · Classic' : 'Try Beta UI';
        }
        if (shortLabel) {
            shortLabel.textContent = beta ? 'Classic' : 'Beta UI';
        }
    }

    function setUiMode(mode, notify = false) {
        if (mode === 'beta') {
            ensureBackdrop();
            root.setAttribute('data-ui', 'beta');
        } else {
            root.removeAttribute('data-ui');
        }
        try {
            localStorage.setItem(STORAGE_KEY, mode);
        } catch (e) {
            // Ignore storage errors
        }
        syncButtonState();
        if (notify) {
            showUiToast(
                mode === 'beta'
                    ? 'Switched to Glacier Horizon (Beta UI)'
                    : 'Switched back to Classic UI'
            );
        }
    }

    // Initialize state
    if (isBetaActive()) {
        ensureBackdrop();
    }
    syncButtonState();

    if (switchBtn) {
        switchBtn.addEventListener('click', () => {
            const nextMode = isBetaActive() ? 'classic' : 'beta';
            setUiMode(nextMode, true);
        });
    }

    // Interactive cursor glow & subtle scroll depth (runs only when Beta UI is active)
    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!prefersReducedMotion) {
        let rafPointerPending = false;
        let lastX = '50%';
        let lastY = '35%';

        window.addEventListener('pointermove', (e) => {
            if (!isBetaActive()) return;
            const backdrop = document.getElementById('glacier-backdrop');
            if (!backdrop) return;
            lastX = `${((e.clientX / window.innerWidth) * 100).toFixed(1)}%`;
            lastY = `${((e.clientY / window.innerHeight) * 100).toFixed(1)}%`;
            if (!rafPointerPending) {
                rafPointerPending = true;
                requestAnimationFrame(() => {
                    backdrop.style.setProperty('--glacier-mx', lastX);
                    backdrop.style.setProperty('--glacier-my', lastY);
                    rafPointerPending = false;
                });
            }
        }, { passive: true });

        let rafScrollPending = false;
        window.addEventListener('scroll', () => {
            if (!isBetaActive()) return;
            const backdrop = document.getElementById('glacier-backdrop');
            if (!backdrop) return;
            if (!rafScrollPending) {
                rafScrollPending = true;
                requestAnimationFrame(() => {
                    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
                    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
                    backdrop.style.setProperty('--glacier-scroll', progress.toFixed(3));
                    rafScrollPending = false;
                });
            }
        }, { passive: true });
    }

    // Calm backdrop automatically while reader / book / comment modals are open
    const modalSelector = '.book-modal-overlay, .text-reader-overlay, .comments-modal-overlay, .confirm-modal-overlay';
    function syncReadingCalmState() {
        const anyOpen = Array.from(document.querySelectorAll(modalSelector)).some(el => el.classList.contains('active'));
        document.body.classList.toggle('reading-calm', anyOpen);
    }

    const modalObserver = new MutationObserver(syncReadingCalmState);
    modalObserver.observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['class']
    });
}