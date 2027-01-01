/**
 * HA-BPMN-Manager: Settings & Certificate Preview Entry Point
 *
 * Minimal entry loaded exclusively on the plugin settings page to provide
 * tab persistence, media uploader bindings, color picker initialization, and
 * live vector certificate preview without pulling bpmn-js.
 *
 * @package HA_BPMN_Manager
 */

import '../modules/set-public-path.js';
import { showCertificateModal } from '../modules/quest/certificate.js';
import '../modules/quest/quest-hud.css';

if (typeof window !== 'undefined') {
  window.haBpmnShowCertificate = showCertificateModal;
}

function initSettingsDashboard() {
  const settings = (typeof window !== 'undefined' && window.bpmnSettings) || {};
  const sI18n = settings.settingsI18n || {};

  const tabButtons = document.querySelectorAll('.ha-tab-btn');
  const tabContents = document.querySelectorAll('.ha-tab-content');

  const switchTab = (tabId) => {
    tabButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    tabContents.forEach((content) => {
      content.classList.toggle('active', content.id === tabId);
    });
    if (window.history && window.history.replaceState) {
      const cleanTab = tabId.replace('tab-', '');
      let newUrl = '';
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('tab', cleanTab);
        newUrl = url.toString();
      } catch (_) {
        const cleanSearch = window.location.search.replace(/([?&])tab=[^&]*(&|$)/, (_, p1, p2) => (p2 === '&' ? p1 : ''));
        const sep = cleanSearch ? '&' : '?';
        newUrl = `${window.location.protocol}//${window.location.host}${window.location.pathname}${cleanSearch}${sep}tab=${encodeURIComponent(cleanTab)}`;
      }
      window.history.replaceState(null, null, newUrl);
      const refInput = document.querySelector('input[name="_wp_http_referer"]');
      if (refInput && newUrl) {
        try {
          const parsedRef = new URL(newUrl, window.location.origin);
          refInput.value = parsedRef.pathname + parsedRef.search;
        } catch (_) {}
      }
    }
  };

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', function() {
      switchTab(this.getAttribute('data-tab'));
    });
  });

  if (typeof window.jQuery !== 'function') {
    return;
  }

  window.jQuery(document).ready(($) => {
    if (typeof window.wp !== 'undefined' && window.wp.media) {
      $(document).on('click', '.ha-btn-upload-media', function(e) {
        e.preventDefault();
        const btn = $(this);
        const targetInput = $('#' + btn.data('target'));
        const targetPreview = $('#' + btn.data('preview'));

        const frame = window.wp.media({
          title: sI18n.selectImage || 'Select Image',
          button: { text: sI18n.useImage || 'Use Image' },
          multiple: false
        });

        frame.on('select', () => {
          const attachment = frame.state().get('selection').first().toJSON();
          targetInput.val(attachment.url);
          if (targetPreview.length) {
            targetPreview.attr('src', attachment.url).show();
          }
        });

        frame.open();
      });

      $(document).on('click', '.ha-btn-remove-media', function(e) {
        e.preventDefault();
        const btn = $(this);
        const targetInput = $('#' + btn.data('target'));
        const targetPreview = $('#' + btn.data('preview'));
        targetInput.val('');
        if (targetPreview.length) {
          targetPreview.attr('src', '').hide();
        }
      });
    }

    if ($.fn.wpColorPicker) {
      $('.ha-color-picker').wpColorPicker();
    }

    $(document).on('click', '.ha-btn-preview-cert', (e) => {
      e.preventDefault();
      const certConfig = {
        headerTitle: $('#cert_header_title').val() || '',
        authorityText: $('#cert_authority_text').val() || 'HA-BPMN Guild Governance',
        idPrefix: $('#cert_id_prefix').val() || 'HA-BPMN-',
        titleMode: $('#cert_title_mode').val() || 'dynamic',
        customTitle: $('#cert_custom_title').val() || '',
        customSubtitle: $('#cert_custom_subtitle').val() || '',
        introText: $('#cert_intro_text').val() || '',
        customDedication: $('#cert_custom_dedication').val() || '',
        showBadges: $('#cert_show_badges').is(':checked'),
        signatureMode: $('#cert_signature_mode').val() || 'single',
        signatureImage: $('#cert_signature_image').val() || '',
        signerName: $('#cert_signer_name').val() || '',
        signerTitle: $('#cert_signer_title').val() || '',
        signatureImage2: $('#cert_signature_image_2').val() || '',
        signerName2: $('#cert_signer_name_2').val() || '',
        signerTitle2: $('#cert_signer_title_2').val() || '',
        sealImage: $('#cert_seal_image').val() || '',
        sealText: $('#cert_seal_text').val() || '',
        watermarkImage: $('#cert_watermark_image').val() || '',
        colorTheme: $('#cert_color_theme').val() || 'honor_adaptive',
        customColor: $('#cert_custom_color').val() || '#bf953f'
      };

      window.haBpmnShowCertificate({
        isPreview: true,
        userName: settings.currentUser || sI18n.sampleUser || 'Sample User',
        xp: 2000,
        completedChaptersCount: 6,
        totalChaptersCount: 6,
        completedChallenges: [
          'challenge_orphan',
          'challenge_deadlock',
          'challenge_missing_end',
          'challenge_join_fork',
          'challenge_implicit_split',
          'challenge_duplicate_flows',
          'challenge_missing_start',
          'challenge_double_start'
        ],
        totalChallengesCount: 8,
        certificate: certConfig,
        lang: (settings.language || 'en').slice(0, 2)
      });
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSettingsDashboard);
} else {
  initSettingsDashboard();
}
