(function () {
  'use strict';

  function initStrength(input) {
    if (input.dataset.strengthBound) return;
    input.dataset.strengthBound = '1';
    var form = input.form || document;
    var meter = form.querySelector('[data-password-meter]');
    if (!meter) return;
    var fill = meter.querySelector('[data-password-fill]');
    var label = meter.querySelector('[data-password-label]');

    function evaluate(value) {
      if (!value) return { points: 0, label: 'noch keine Eingabe', level: 'empty' };
      var points = 0;
      if (value.length >= 10) points += 1;
      if (value.length >= 14) points += 2;
      if (/[a-z]/.test(value) && /[A-Z]/.test(value)) points += 1;
      if (/\d/.test(value)) points += 1;
      if (/[^A-Za-z0-9]/.test(value)) points += 1;
      if (points <= 1) return { points: points, label: 'schwach', level: 'weak' };
      if (points === 2) return { points: points, label: 'mittel', level: 'fair' };
      if (points === 3 || points === 4) return { points: points, label: 'stark', level: 'good' };
      return { points: points, label: 'sehr stark', level: 'strong' };
    }

    function update() {
      var result = evaluate(input.value);
      if (fill) fill.style.width = (result.level === 'empty' ? 0 : Math.min(100, 20 + result.points * 13)) + '%';
      if (label) label.textContent = 'Passwortstärke: ' + result.label;
      meter.setAttribute('data-level', result.level);
    }

    input.addEventListener('input', update);
    update();
  }

  // Team-Zeilen tragen das versteckte Avatar-Feld auf Zeilenebene, Logo/Favicon im Upload-Block.
  function uploadScope(element, fallback) {
    return element.closest('[data-row]') || element.closest('[data-upload-block]') || fallback;
  }

  function initUploads(root) {
    root.querySelectorAll('input[type="file"][data-upload-target]').forEach(function (input) {
      if (input.dataset.uploadBound) return;
      input.dataset.uploadBound = '1';
      input.addEventListener('change', function () {
        var block = uploadScope(input, root);
        var target = input.dataset.uploadTarget;
        var hidden = block.querySelector('input[type="hidden"][name="' + target + '"]');
        var errorEl = block.querySelector('[data-upload-error="' + target + '"]');
        var preview = block.querySelector('[data-preview="' + target + '"]');
        var flagInput = block.querySelector('[data-remove-flag-input]');
        var label = input.dataset.uploadLabel || 'Bild';
        var maxBytes = Number(input.dataset.maxBytes || 0);
        if (errorEl) errorEl.textContent = '';
        var file = input.files && input.files[0];
        if (!file) return;
        var allowed = ['image/png', 'image/jpeg', 'image/webp'];
        if (allowed.indexOf(file.type) === -1) {
          if (errorEl) errorEl.textContent = label + ': Bitte nur PNG, JPG oder WebP wählen.';
          input.value = '';
          return;
        }
        if (maxBytes && file.size > maxBytes) {
          if (errorEl) errorEl.textContent = label + ': Die Datei ist zu groß (höchstens ' + Math.round(maxBytes / 1024) + ' KB).';
          input.value = '';
          return;
        }
        var reader = new FileReader();
        reader.onload = function () {
          if (typeof reader.result !== 'string') return;
          if (hidden) hidden.value = reader.result;
          if (flagInput) flagInput.value = '0';
          if (preview) {
            preview.textContent = '';
            var img = document.createElement('img');
            img.src = reader.result;
            img.alt = label + '-Vorschau';
            preview.appendChild(img);
          }
        };
        reader.onerror = function () {
          if (errorEl) errorEl.textContent = label + ': Die Datei konnte nicht gelesen werden.';
        };
        reader.readAsDataURL(file);
      });
    });

    root.querySelectorAll('[data-clear-target]').forEach(function (button) {
      if (button.dataset.clearBound) return;
      button.dataset.clearBound = '1';
      button.addEventListener('click', function () {
        var block = uploadScope(button, root);
        var target = button.dataset.clearTarget;
        var hidden = block.querySelector('input[type="hidden"][name="' + target + '"]');
        var fileInput = block.querySelector('input[type="file"]');
        var preview = block.querySelector('[data-preview="' + target + '"]');
        var errorEl = block.querySelector('[data-upload-error="' + target + '"]');
        var flagName = button.dataset.removeFlag;
        var flagInput = flagName ? block.querySelector('input[name="' + flagName + '"]') : null;
        if (hidden) hidden.value = '';
        if (fileInput) fileInput.value = '';
        if (flagInput) flagInput.value = '1';
        if (errorEl) errorEl.textContent = '';
        if (preview) {
          preview.textContent = '';
          var marker = document.createElement('span');
          marker.className = 'mono-label';
          marker.textContent = 'Entfernt';
          preview.appendChild(marker);
        }
      });
    });
  }

  function bindRowRemove(root) {
    root.querySelectorAll('[data-remove-row]').forEach(function (button) {
      if (button.dataset.removeBound) return;
      button.dataset.removeBound = '1';
      button.addEventListener('click', function () {
        var row = button.closest('[data-row]');
        if (row) row.remove();
      });
    });
  }

  var newRowCounter = 0;

  function addRow(kind) {
    var template = document.getElementById(kind + '-row-template');
    var rows = document.querySelector('[data-rows="' + kind + '"]');
    if (!template || !rows) return;
    newRowCounter += 1;
    var html = template.innerHTML.replace(/__INDEX__/g, 'neu' + newRowCounter + '-' + Date.now());
    var wrapper = document.createElement('div');
    wrapper.innerHTML = html.trim();
    var row = wrapper.firstElementChild;
    if (!row) return;
    rows.appendChild(row);
    initUploads(row);
    bindRowRemove(row);
    var sortInput = row.querySelector('input[name="service_sort"]');
    if (sortInput && !sortInput.value) {
      var values = Array.prototype.map.call(rows.querySelectorAll('input[name="service_sort"]'), function (field) {
        return parseInt(field.value, 10) || 0;
      });
      sortInput.value = String(Math.max.apply(null, [0].concat(values)) + 10);
    }
    var firstField = row.querySelector('input[type="text"], input[type="email"], input[type="password"]');
    if (firstField) firstField.focus();
  }

  function init() {
    document.querySelectorAll('input[data-password-meter-input]').forEach(initStrength);
    initUploads(document);
    bindRowRemove(document);

    document.querySelectorAll('[data-add-row]').forEach(function (button) {
      if (button.dataset.addBound) return;
      button.dataset.addBound = '1';
      button.addEventListener('click', function () {
        addRow(button.dataset.addRow);
      });
    });

    document.querySelectorAll('.setup-color-row input[type="color"]').forEach(function (input) {
      input.addEventListener('input', function () {
        var code = input.parentElement ? input.parentElement.querySelector('code') : null;
        if (code) code.textContent = input.value;
      });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
