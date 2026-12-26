'use strict';

(function () {
  function prefersReducedMotion() {
    return Boolean(
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  function initNavigation() {
    var toggle = document.querySelector('.nav-toggle');
    var nav = document.getElementById('primary-nav');
    if (!toggle || !nav) return;

    var label = toggle.querySelector('.nav-toggle-label');

    function setOpen(open) {
      nav.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
      if (label) label.textContent = open ? 'Schließen' : 'Menü';
    }

    toggle.addEventListener('click', function () {
      setOpen(!nav.classList.contains('is-open'));
    });

    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        setOpen(false);
        toggle.focus();
      }
    });

    document.addEventListener('click', function (event) {
      if (!nav.classList.contains('is-open')) return;
      if (nav.contains(event.target) || toggle.contains(event.target)) return;
      setOpen(false);
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 980 && nav.classList.contains('is-open')) setOpen(false);
    });
  }

  function initAdminNavigation() {
    var toggle = document.querySelector('.admin-menu-toggle');
    var sidebar = document.getElementById('admin-sidebar');
    if (!toggle || !sidebar) return;

    toggle.addEventListener('click', function () {
      var open = !sidebar.classList.contains('is-open');
      sidebar.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && sidebar.classList.contains('is-open') && window.innerWidth <= 1024) {
        sidebar.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
      }
    });
  }

  function initConfirmations() {
    document.querySelectorAll('form[data-confirm]').forEach(function (form) {
      form.addEventListener('submit', function (event) {
        var message = form.getAttribute('data-confirm') || 'Bist du sicher?';
        if (!window.confirm(message)) event.preventDefault();
      });
    });
  }

  // Sanftes Einblenden beim Scrollen. Ohne JavaScript oder bei reduzierter
  // Bewegung bleibt alles sofort sichtbar.
  function initReveal() {
    var targets = document.querySelectorAll('[data-reveal]');
    if (!targets.length) return;
    var root = document.documentElement;
    var revealAll = function () {
      targets.forEach(function (target) {
        target.classList.add('reveal-in');
      });
    };

    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      revealAll();
      return;
    }

    try {
      // Staffelung für Geschwister-Elemente (z. B. Feature-Karten).
      targets.forEach(function (target) {
        var parent = target.parentElement;
        if (!parent) return;
        var siblings = Array.prototype.filter.call(parent.children, function (child) {
          return child.hasAttribute && child.hasAttribute('data-reveal');
        });
        if (siblings.length < 2) return;
        var index = siblings.indexOf(target);
        if (index > 0) target.classList.add('reveal-delay-' + Math.min(index, 5));
      });

      root.classList.add('has-reveal');
      var observer = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (!entry.isIntersecting) return;
            entry.target.classList.add('reveal-in');
            observer.unobserve(entry.target);
          });
        },
        { rootMargin: '0px 0px -7% 0px', threshold: 0.06 }
      );

      targets.forEach(function (target) {
        observer.observe(target);
      });
    } catch (error) {
      root.classList.remove('has-reveal');
      revealAll();
    }
  }

  // Zahlen in Status und Konsole ruhig hochzählen, sobald sie sichtbar sind.
  function initCounters() {
    var counters = document.querySelectorAll('[data-count]');
    if (!counters.length) return;
    var reduce = prefersReducedMotion();

    function animate(counter) {
      if (counter.getAttribute('data-counted') === '1') return;
      var target = Number.parseInt(counter.getAttribute('data-count'), 10);
      if (!Number.isFinite(target) || target <= 0 || reduce) return;
      counter.setAttribute('data-counted', '1');
      var duration = target > 20 ? 900 : 700;
      var start = null;

      function step(timestamp) {
        if (start === null) start = timestamp;
        var progress = Math.min((timestamp - start) / duration, 1);
        var eased = 1 - Math.pow(1 - progress, 3);
        counter.textContent = String(Math.round(target * eased));
        if (progress < 1) {
          window.requestAnimationFrame(step);
        } else {
          counter.textContent = String(target);
        }
      }

      window.requestAnimationFrame(step);
    }

    if (reduce || !('IntersectionObserver' in window)) return;

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          animate(entry.target);
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.4 }
    );

    counters.forEach(function (counter) {
      observer.observe(counter);
    });
  }

  function init() {
    initNavigation();
    initAdminNavigation();
    initConfirmations();
    initReveal();
    initCounters();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
