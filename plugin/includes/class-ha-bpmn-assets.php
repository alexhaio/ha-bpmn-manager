<?php
/**
 * Asset management class for HA-BPMN-Manager.
 *
 * @package HA_BPMN_Manager
 */

namespace HA_BPMN;

defined( 'ABSPATH' ) || exit;

/**
 * Handles enqueuing of CSS stylesheets and JavaScript bundles.
 */
class Assets {

	/**
	 * Instance of this class.
	 *
	 * @var Assets|null
	 */
	private static $instance = null;

	/**
	 * Whether shared assets have already been registered in this request.
	 *
	 * @var bool
	 */
	private $assets_registered = false;

	/**
	 * Returns the singleton instance.
	 *
	 * @return Assets
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Constructor. Registers hooks.
	 */
	private function __construct() {
		add_action( 'wp_enqueue_scripts', [ $this, 'enqueue_frontend_assets' ] );
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_admin_assets' ] );
	}

	/**
	 * Retrieve consolidated BPMN module settings and user locale.
	 *
	 * @param bool $is_admin Whether the settings are for an admin view.
	 * @return array
	 */
	public function get_settings( $is_admin = false ) {
		$user_locale     = get_user_locale();
		$plugin_settings = CPT::get_plugin_settings();

		// Determine preferred template and UI language from backend setting or WP user locale.
		$has_custom_default = ( ! empty( $plugin_settings['default_template_lang'] ) && 'auto' !== $plugin_settings['default_template_lang'] );
		$clean_locale       = strtolower( str_replace( '-', '_', (string) $user_locale ) );
		if ( false !== strpos( $clean_locale, 'tw' ) || false !== strpos( $clean_locale, 'hk' ) || false !== strpos( $clean_locale, 'hant' ) ) {
			$locale_lang = 'zh_TW';
		} else {
			$locale_lang = substr( $clean_locale, 0, 2 );
		}
		$template_lang      = $has_custom_default ? $plugin_settings['default_template_lang'] : $locale_lang;
		$language           = $has_custom_default ? $plugin_settings['default_template_lang'] : ( ( 0 === strpos( $clean_locale, 'de' ) ) ? 'de' : 'en' );
		$is_logged_in       = function_exists( 'is_user_logged_in' ) && is_user_logged_in();
		$current_user_name  = '';
		if ( $is_logged_in && function_exists( 'wp_get_current_user' ) ) {
			$user_obj          = wp_get_current_user();
			$current_user_name = ! empty( $user_obj->display_name ) ? (string) $user_obj->display_name : '';
		}

		$frontend_i18n = [
			'zoomIn'             => __( 'Zoom in', 'ha-bpmn-manager' ),
			'zoomOut'            => __( 'Zoom out', 'ha-bpmn-manager' ),
			'fitViewport'        => __( 'Fit to screen', 'ha-bpmn-manager' ),
			'downloadSvg'        => __( 'Download SVG', 'ha-bpmn-manager' ),
			'downloadPng'        => __( 'Download PNG', 'ha-bpmn-manager' ),
			'downloadBpmn'       => __( 'Download BPMN', 'ha-bpmn-manager' ),
			'toggleFullscreen'   => __( 'Fullscreen', 'ha-bpmn-manager' ),
			'search'             => __( 'Search', 'ha-bpmn-manager' ),
			'searchPlaceholder'  => __( 'Search diagram...', 'ha-bpmn-manager' ),
			'noMatches'          => __( 'No matches found', 'ha-bpmn-manager' ),
			'previousMatch'      => __( 'Previous match', 'ha-bpmn-manager' ),
			'nextMatch'          => __( 'Next match', 'ha-bpmn-manager' ),
			'closeSearch'        => __( 'Close search', 'ha-bpmn-manager' ),
			'taskDetails'        => __( 'Process Step Details', 'ha-bpmn-manager' ),
			'stepType'           => __( 'Step Type', 'ha-bpmn-manager' ),
			'assignedRole'       => __( 'Assigned Role / Lane', 'ha-bpmn-manager' ),
			'documentation'      => __( 'QM Instructions & Documentation', 'ha-bpmn-manager' ),
			'noDocumentation'    => __( 'No additional instructions provided for this step.', 'ha-bpmn-manager' ),
			'technicalId'        => __( 'Technical ID', 'ha-bpmn-manager' ),
			'close'              => __( 'Close', 'ha-bpmn-manager' ),
			'unnamedActivity'    => __( 'Unnamed Activity', 'ha-bpmn-manager' ),
			'activity'           => __( 'Activity', 'ha-bpmn-manager' ),
			'task'               => __( 'Task', 'ha-bpmn-manager' ),
			'userTask'           => __( 'User Task', 'ha-bpmn-manager' ),
			'serviceTask'        => __( 'Service Task', 'ha-bpmn-manager' ),
			'sendTask'           => __( 'Send Task', 'ha-bpmn-manager' ),
			'receiveTask'        => __( 'Receive Task', 'ha-bpmn-manager' ),
			'manualTask'         => __( 'Manual Task', 'ha-bpmn-manager' ),
			'businessRuleTask'   => __( 'Business Rule Task', 'ha-bpmn-manager' ),
			'scriptTask'         => __( 'Script Task', 'ha-bpmn-manager' ),
			'subProcess'         => __( 'Sub-Process', 'ha-bpmn-manager' ),
			'callActivity'       => __( 'Call Activity', 'ha-bpmn-manager' ),
			'stepCompleted'      => __( 'Completed', 'ha-bpmn-manager' ),
			'stepActive'         => __( 'In Progress', 'ha-bpmn-manager' ),
		];

		$payload = [
			'admin'           => (bool) $is_admin,
			'isLoggedIn'      => $is_logged_in,
			'assetsUrl'       => HA_BPMN_URL . 'assets/',
			'language'        => $language,
			'siteLanguage'    => $template_lang,
			'defaultLanguage' => ! empty( $plugin_settings['default_template_lang'] ) ? $plugin_settings['default_template_lang'] : 'auto',
			'rest_nonce'      => $is_logged_in ? wp_create_nonce( 'wp_rest' ) : '',
			'rest_base'       => rest_url( 'ha-bpmn/v1/' ),
			'modules'         => [
				'simulation' => ! empty( $plugin_settings['module_simulation'] ),
				'minimap'    => ! empty( $plugin_settings['module_minimap'] ),
				'linter'     => ! empty( $plugin_settings['module_linter'] ),
				'properties' => ! empty( $plugin_settings['module_properties'] ),
				'quest'      => ! empty( $plugin_settings['module_quest'] ),
				'templates'  => ! empty( $plugin_settings['module_templates'] ),
				'handbook'   => ! empty( $plugin_settings['module_handbook'] ),
			],
			'frontend'        => [
				'defaultHeight' => (int) $plugin_settings['frontend_default_height'],
				'allowZoom'     => ! empty( $plugin_settings['frontend_allow_zoom'] ),
				'allowDownload' => ! empty( $plugin_settings['frontend_allow_download'] ),
				'tokenSim'      => ! empty( $plugin_settings['frontend_token_sim'] ),
			],
			'i18n'            => $frontend_i18n,
		];

		if ( ! $is_admin ) {
			return $payload;
		}

		$payload['currentUser'] = $current_user_name;
		$payload['certificate'] = [
			'headerTitle'       => ! empty( $plugin_settings['cert_header_title'] ) ? $plugin_settings['cert_header_title'] : '',
			'authorityText'     => ! empty( $plugin_settings['cert_authority_text'] ) ? $plugin_settings['cert_authority_text'] : 'HA-BPMN Guild Governance',
			'titleMode'         => ! empty( $plugin_settings['cert_title_mode'] ) ? $plugin_settings['cert_title_mode'] : 'dynamic',
			'customTitle'       => ! empty( $plugin_settings['cert_custom_title'] ) ? $plugin_settings['cert_custom_title'] : '',
			'customSubtitle'    => ! empty( $plugin_settings['cert_custom_subtitle'] ) ? $plugin_settings['cert_custom_subtitle'] : '',
			'introText'         => ! empty( $plugin_settings['cert_intro_text'] ) ? $plugin_settings['cert_intro_text'] : '',
			'customDedication'  => ! empty( $plugin_settings['cert_custom_dedication'] ) ? $plugin_settings['cert_custom_dedication'] : '',
			'showBadges'        => '0' !== ( $plugin_settings['cert_show_badges'] ?? '1' ),
			'colorTheme'        => ! empty( $plugin_settings['cert_color_theme'] ) ? $plugin_settings['cert_color_theme'] : 'honor_adaptive',
			'customColor'       => ! empty( $plugin_settings['cert_custom_color'] ) ? $plugin_settings['cert_custom_color'] : '#bf953f',
			'sealImage'         => ! empty( $plugin_settings['cert_seal_image'] ) ? esc_url_raw( $plugin_settings['cert_seal_image'] ) : '',
			'sealText'          => ! empty( $plugin_settings['cert_seal_text'] ) ? $plugin_settings['cert_seal_text'] : '',
			'signatureMode'     => ! empty( $plugin_settings['cert_signature_mode'] ) ? $plugin_settings['cert_signature_mode'] : 'single',
			'signatureImage'    => ! empty( $plugin_settings['cert_signature_image'] ) ? esc_url_raw( $plugin_settings['cert_signature_image'] ) : '',
			'signerName'        => ! empty( $plugin_settings['cert_signer_name'] ) ? $plugin_settings['cert_signer_name'] : '',
			'signerTitle'       => ! empty( $plugin_settings['cert_signer_title'] ) ? $plugin_settings['cert_signer_title'] : '',
			'signatureImage2'   => ! empty( $plugin_settings['cert_signature_image_2'] ) ? esc_url_raw( $plugin_settings['cert_signature_image_2'] ) : '',
			'signerName2'       => ! empty( $plugin_settings['cert_signer_name_2'] ) ? $plugin_settings['cert_signer_name_2'] : '',
			'signerTitle2'      => ! empty( $plugin_settings['cert_signer_title_2'] ) ? $plugin_settings['cert_signer_title_2'] : '',
			'watermarkImage'    => ! empty( $plugin_settings['cert_watermark_image'] ) ? esc_url_raw( $plugin_settings['cert_watermark_image'] ) : '',
			'idPrefix'          => ! empty( $plugin_settings['cert_id_prefix'] ) ? $plugin_settings['cert_id_prefix'] : 'HA-BPMN-',
		];
		$payload['achievementApi'] = [
			'available' => class_exists( '\HA_Achievement\API' ),
			'restUrl'   => esc_url_raw( rest_url( 'ha-achievement/v1/' ) ),
			'nonce'     => wp_create_nonce( 'wp_rest' ),
			'userId'    => get_current_user_id(),
		];
		$payload['settingsI18n'] = [
			'selectImage' => __( 'Select Image', 'ha-bpmn-manager' ),
			'useImage'    => __( 'Use Image', 'ha-bpmn-manager' ),
			'sampleUser'  => __( 'Sample User', 'ha-bpmn-manager' ),
		];
		$payload['i18n'] = array_merge(
			$frontend_i18n,
			[
				'unsavedWarning'        => __( 'You have unsaved changes in your BPMN diagram. Do you really want to leave?', 'ha-bpmn-manager' ),
				'dropFilePrompt'        => __( 'Drop BPMN file here to import', 'ha-bpmn-manager' ),
				'dropFileSubtitle'      => __( 'Release to import .bpmn or .xml directly into diagram', 'ha-bpmn-manager' ),
				'import'                => __( 'Import', 'ha-bpmn-manager' ),
				'importError'           => __( 'Failed to import BPMN diagram.', 'ha-bpmn-manager' ),
				'importSuccess'         => __( 'Diagram imported successfully.', 'ha-bpmn-manager' ),
				'invalidXml'            => __( 'The selected file is not a valid BPMN 2.0 XML document.', 'ha-bpmn-manager' ),
				'invalidFileType'       => __( 'Invalid file format. Please upload a .bpmn or .xml file.', 'ha-bpmn-manager' ),
				'fileReadError'         => __( 'Error reading the file.', 'ha-bpmn-manager' ),
				'autoLayout'            => __( 'Auto-Layout', 'ha-bpmn-manager' ),
				'autoLayoutError'       => __( 'Error during automatic layout calculation.', 'ha-bpmn-manager' ),
				'templates'             => __( 'Templates', 'ha-bpmn-manager' ),
				'selectTemplate'        => __( 'Select Process Template', 'ha-bpmn-manager' ),
				'selectTemplateIntro'   => __( 'Choose a ready-made template as a starting point for your BPMN 2.0 process:', 'ha-bpmn-manager' ),
				'useTemplate'           => __( 'Use template', 'ha-bpmn-manager' ),
				'unsavedConfirm'        => __( 'Unsaved changes will be lost. Do you really want to proceed?', 'ha-bpmn-manager' ),
				'history'               => __( 'Revision History', 'ha-bpmn-manager' ),
				'loadingRevisions'      => __( 'Loading revisions...', 'ha-bpmn-manager' ),
				'computingDiff'         => __( 'Computing semantic diff...', 'ha-bpmn-manager' ),
				'restore'               => __( 'Restore', 'ha-bpmn-manager' ),
				'compare'               => __( 'Compare', 'ha-bpmn-manager' ),
				'added'                 => __( 'Added', 'ha-bpmn-manager' ),
				'modified'              => __( 'Modified', 'ha-bpmn-manager' ),
				'deleted'               => __( 'Deleted', 'ha-bpmn-manager' ),
				'noChanges'             => __( 'No structural changes detected between these versions.', 'ha-bpmn-manager' ),
				'restoreConfirm'        => __( 'Do you really want to restore this revision? Current unsaved changes will be overwritten.', 'ha-bpmn-manager' ),
				'qmHandbook'            => __( 'QM Handbook', 'ha-bpmn-manager' ),
				'processHandbook'       => __( 'Process Documentation & QM Handbook', 'ha-bpmn-manager' ),
				'processSteps'          => __( 'Process Steps Overview', 'ha-bpmn-manager' ),
				'stepNumber'            => __( 'Step', 'ha-bpmn-manager' ),
				'stepName'              => __( 'Name / Action', 'ha-bpmn-manager' ),
				'printHandbook'         => __( 'Print Handbook', 'ha-bpmn-manager' ),
				'properties'            => __( 'Properties', 'ha-bpmn-manager' ),
				'savedVersions'         => __( 'Saved Versions', 'ha-bpmn-manager' ),
				'diffAnalysis'          => __( 'Diff Analysis vs Current Version', 'ha-bpmn-manager' ),
				'selectRevisionHelp'    => __( 'Select a revision on the left to semantically analyze changes.', 'ha-bpmn-manager' ),
				'noXmlInRevision'       => __( 'No BPMN definition is stored in this revision.', 'ha-bpmn-manager' ),
				'elementAdded'          => __( 'Element added:', 'ha-bpmn-manager' ),
				'elementChanged'        => __( 'Element content changed:', 'ha-bpmn-manager' ),
				'layoutChanged'         => __( 'Position/layout changed:', 'ha-bpmn-manager' ),
				'elementDeleted'        => __( 'Element deleted:', 'ha-bpmn-manager' ),
				'identicalRevision'     => __( 'This revision is identical to the current editor state.', 'ha-bpmn-manager' ),
				'restoreError'          => __( 'Error restoring revision:', 'ha-bpmn-manager' ),
				'allowPopups'           => __( 'Please allow popups to open the QM Handbook.', 'ha-bpmn-manager' ),
				'qmHandbookTitle'       => __( 'Quality Management Handbook', 'ha-bpmn-manager' ),
				'qmHandbookSubtitle'    => __( 'Standard process documentation compliant with BPMN 2.0 specification', 'ha-bpmn-manager' ),
				'dateLabel'             => __( 'Date:', 'ha-bpmn-manager' ),
				'statusLabel'           => __( 'Status:', 'ha-bpmn-manager' ),
				'statusValue'           => __( 'Approved / Production', 'ha-bpmn-manager' ),
				'overviewHeading'       => __( '1. Process Overview & Flow Diagram', 'ha-bpmn-manager' ),
				'stepsHeading'          => __( '2. Process Steps & Operating Procedures', 'ha-bpmn-manager' ),
				'colStep'               => __( 'Process Step', 'ha-bpmn-manager' ),
				'colType'               => __( 'Type', 'ha-bpmn-manager' ),
				'colRole'               => __( 'Responsible', 'ha-bpmn-manager' ),
				'colDoc'                => __( 'Operating Procedure & Description', 'ha-bpmn-manager' ),
				'colNext'               => __( 'Next Step', 'ha-bpmn-manager' ),
				'noDoc'                 => __( 'No special operating procedure', 'ha-bpmn-manager' ),
				'noSvg'                 => __( 'No SVG graphic available.', 'ha-bpmn-manager' ),
				'printPdf'              => __( 'Print / Save as PDF', 'ha-bpmn-manager' ),
				'startEvent'            => __( 'Start Event', 'ha-bpmn-manager' ),
				'endEvent'              => __( 'End Event', 'ha-bpmn-manager' ),
				'intermediateEvent'     => __( 'Intermediate Event', 'ha-bpmn-manager' ),
				'exclusiveGateway'      => __( 'Exclusive Gateway (XOR)', 'ha-bpmn-manager' ),
				'parallelGateway'       => __( 'Parallel Gateway (AND)', 'ha-bpmn-manager' ),
				'inclusiveGateway'      => __( 'Inclusive Gateway (OR)', 'ha-bpmn-manager' ),
				'unnamedStep'           => __( '(Unnamed)', 'ha-bpmn-manager' ),
				'xmlEmpty'              => __( 'XML content must not be empty.', 'ha-bpmn-manager' ),
				'xmlUnsafeDecl'         => __( 'XML DOCTYPE and ENTITY declarations are not permitted.', 'ha-bpmn-manager' ),
				'xmlSyntaxError'        => __( 'Invalid XML syntax.', 'ha-bpmn-manager' ),
				'xmlMissingDefinitions' => __( 'Root element must be <bpmn:definitions>.', 'ha-bpmn-manager' ),
				'xmlValid'              => __( 'Valid BPMN 2.0 XML', 'ha-bpmn-manager' ),
				'xmlSaveError'          => __( 'Cannot save: the XML code contains syntax errors. Please fix them or switch back to Visual mode.', 'ha-bpmn-manager' ),
			]
		);

		return $payload;
	}

	/**
	 * Retrieve the standardized asset version string.
	 *
	 * Uses HA_BPMN_VERSION as the single source of truth across all scripts and styles.
	 * If SCRIPT_DEBUG is active, appends the file modification timestamp for real-time development cache-busting.
	 *
	 * @param string $rel_path Optional relative file path to check filemtime in SCRIPT_DEBUG mode.
	 * @return string Asset version string.
	 */
	public static function get_asset_version( $rel_path = '' ) {
		if ( defined( 'SCRIPT_DEBUG' ) && SCRIPT_DEBUG && ! empty( $rel_path ) && file_exists( HA_BPMN_PATH . $rel_path ) ) {
			return HA_BPMN_VERSION . '.' . filemtime( HA_BPMN_PATH . $rel_path );
		}
		return HA_BPMN_VERSION;
	}

	/**
	 * Register and enqueue a dedicated split entry point (frontend-viewer, admin-modeler, or settings-cert).
	 *
	 * @param string $entry    Entry slug ('frontend-viewer', 'admin-modeler', 'settings-cert').
	 * @param bool   $is_admin Whether in admin context.
	 */
	private function register_entry_assets( $entry, $is_admin = false ) {
		$handle = 'ha-bpmn-' . $entry;
		if ( ! $this->assets_registered ) {
			$this->assets_registered = true;
			$layout_fix_css          = 'assets/css/bpmn-layout-fix.css';
			if ( file_exists( HA_BPMN_PATH . $layout_fix_css ) ) {
				wp_enqueue_style(
					'ha-bpmn-layout-fix',
					HA_BPMN_URL . $layout_fix_css,
					[],
					self::get_asset_version( $layout_fix_css )
				);
			}
		}

		$js_file = 'assets/js/' . $entry . '.min.js';
		if ( file_exists( HA_BPMN_PATH . $js_file ) ) {
			wp_register_script(
				$handle,
				HA_BPMN_URL . $js_file,
				[],
				self::get_asset_version( $js_file ),
				true
			);
			wp_localize_script(
				$handle,
				'bpmnSettings',
				$this->get_settings( $is_admin )
			);
		}

		$css_file = 'assets/css/' . $entry . '.min.css';
		if ( file_exists( HA_BPMN_PATH . $css_file ) ) {
			wp_enqueue_style(
				$handle . '-css',
				HA_BPMN_URL . $css_file,
				[],
				self::get_asset_version( $css_file )
			);
		}
	}

	/**
	 * Enqueue assets for the WordPress Admin.
	 *
	 * @param string $hook_suffix Current admin page hook.
	 */
	public function enqueue_admin_assets( $hook_suffix ) {
		// Intercept deactivation on plugins.php to prompt for data retention choice
		if ( 'plugins.php' === $hook_suffix ) {
			$this->enqueue_deactivation_dialog();
			return;
		}

		global $post_type, $typenow;

		$current_cpt    = ! empty( $typenow ) ? $typenow : $post_type;
		$is_bpmn_screen = ( HA_BPMN_POST_TYPE === $current_cpt || false !== strpos( $hook_suffix, HA_BPMN_POST_TYPE ) );

		if ( ! $is_bpmn_screen ) {
			return;
		}

		// Admin CSS
		$admin_css = 'assets/css/admin.css';
		if ( file_exists( HA_BPMN_PATH . $admin_css ) ) {
			wp_enqueue_style(
				'ha-bpmn-admin',
				HA_BPMN_URL . $admin_css,
				[],
				self::get_asset_version( $admin_css )
			);
		}

		// Lightweight settings & certificate preview entry on settings page
		if ( false !== strpos( $hook_suffix, HA_BPMN_POST_TYPE . '_settings' ) ) {
			wp_enqueue_media();
			wp_enqueue_style( 'wp-color-picker' );
			wp_enqueue_script( 'wp-color-picker' );
			$this->register_entry_assets( 'settings-cert', true );
			wp_enqueue_script( 'ha-bpmn-settings-cert' );
		}

		// Full Modeler entry only on post editor screens
		if ( in_array( $hook_suffix, [ 'post.php', 'post-new.php' ], true ) && HA_BPMN_POST_TYPE === $current_cpt ) {
			$this->register_entry_assets( 'admin-modeler', true );

			if ( function_exists( 'wp_enqueue_code_editor' ) ) {
				$cm_settings = wp_enqueue_code_editor( [ 'type' => 'application/xml' ] );
				if ( false !== $cm_settings ) {
					wp_add_inline_script(
						'ha-bpmn-admin-modeler',
						'window.bpmnSettings = window.bpmnSettings || {}; window.bpmnSettings.codeEditorSettings = ' . wp_json_encode( $cm_settings ) . ';',
						'before'
					);
				}
			}

			wp_enqueue_script( 'ha-bpmn-admin-modeler' );
		}
	}

	/**
	 * Determines whether all BPMN embeds inside a post can be served as Zero-JS static SVGs.
	 *
	 * @param \WP_Post $post Current post object.
	 * @return array{has_embed: bool, needs_js: bool}
	 */
	private function inspect_post_embeds( $post ) {
		$has_embed = false;
		$needs_js  = false;
		$content   = (string) ( $post->post_content ?? '' );

		// 1. Inspect shortcodes [bpmnm] and [bpmn]
		if ( function_exists( 'get_shortcode_regex' ) && ( has_shortcode( $content, 'bpmnm' ) || has_shortcode( $content, 'bpmn' ) ) ) {
			$pattern = '/' . get_shortcode_regex( [ 'bpmnm', 'bpmn' ] ) . '/s';
			if ( preg_match_all( $pattern, $content, $matches, PREG_SET_ORDER ) ) {
				foreach ( $matches as $match ) {
					$has_embed  = true;
					$atts       = shortcode_parse_atts( $match[3] ?? '' );
					$atts       = is_array( $atts ) ? $atts : [];
					$mode       = strtolower( trim( (string) ( $atts['mode'] ?? 'interactive' ) ) );
					$diagram_id = isset( $atts['id'] ) ? (int) $atts['id'] : 0;
					$is_static  = ( 'static' === $mode || 'svg' === $mode );
					$has_svg    = $is_static && $diagram_id > 0 && '' !== CPT::sanitize_svg( get_post_meta( $diagram_id, '_ha_bpmn_svg_cache', true ) );
					if ( ! $has_svg ) {
						$needs_js = true;
					}
				}
			}
		}

		// 2. Inspect Gutenberg blocks ha-bpmn/viewer
		if ( function_exists( 'has_block' ) && has_block( 'ha-bpmn/viewer', $post ) ) {
			$has_embed = true;
			if ( function_exists( 'parse_blocks' ) ) {
				$walk_blocks = static function( $blocks ) use ( &$walk_blocks, &$needs_js ) {
					foreach ( $blocks as $block ) {
						if ( 'ha-bpmn/viewer' === ( $block['blockName'] ?? '' ) ) {
							$attrs      = is_array( $block['attrs'] ?? null ) ? $block['attrs'] : [];
							$mode       = strtolower( trim( (string) ( $attrs['mode'] ?? 'interactive' ) ) );
							$diagram_id = isset( $attrs['diagramId'] ) ? (int) $attrs['diagramId'] : 0;
							$is_static  = ( 'static' === $mode || 'svg' === $mode );
							$has_svg    = $is_static && $diagram_id > 0 && '' !== CPT::sanitize_svg( get_post_meta( $diagram_id, '_ha_bpmn_svg_cache', true ) );
							if ( ! $has_svg ) {
								$needs_js = true;
							}
						}
						if ( ! empty( $block['innerBlocks'] ) ) {
							$walk_blocks( $block['innerBlocks'] );
						}
					}
				};
				$walk_blocks( parse_blocks( $content ) );
			} else {
				$needs_js = true;
			}
		}

		return [
			'has_embed' => $has_embed,
			'needs_js'  => $needs_js,
		];
	}

	/**
	 * Enqueue assets for the Frontend.
	 *
	 * @param bool $force Force enqueue interactive JS regardless of post content check.
	 */
	public function enqueue_frontend_assets( $force = false ) {
		global $post;

		$is_single_bpmn = is_singular( HA_BPMN_POST_TYPE );
		$embed_info     = is_a( $post, 'WP_Post' ) ? $this->inspect_post_embeds( $post ) : [ 'has_embed' => false, 'needs_js' => false ];

		if ( ! $force && ! $is_single_bpmn && ! $embed_info['has_embed'] ) {
			return;
		}

		// Always enqueue lightweight frontend CSS in <head> when any BPMN embed is present (prevents FOUC).
		$frontend_css = 'assets/css/frontend.css';
		if ( file_exists( HA_BPMN_PATH . $frontend_css ) ) {
			wp_enqueue_style(
				'ha-bpmn-frontend',
				HA_BPMN_URL . $frontend_css,
				[],
				self::get_asset_version( $frontend_css )
			);
		}

		// Zero-JS optimization: skip JS bundle completely when all embeds are valid static SVGs.
		if ( $force || $is_single_bpmn || $embed_info['needs_js'] ) {
			$this->register_entry_assets( 'frontend-viewer', false );
			wp_enqueue_script( 'ha-bpmn-frontend-viewer' );
		}
	}

	/**
	 * Enqueue deactivation confirmation dialog on plugins.php.
	 */
	private function enqueue_deactivation_dialog() {
		$css_file = 'assets/css/deactivation-dialog.css';
		$js_file  = 'assets/js/deactivation-dialog.js';

		if ( file_exists( HA_BPMN_PATH . $css_file ) ) {
			wp_enqueue_style(
				'ha-bpmn-deactivate-dialog',
				HA_BPMN_URL . $css_file,
				[],
				self::get_asset_version( $css_file )
			);
		}

		if ( file_exists( HA_BPMN_PATH . $js_file ) ) {
			wp_enqueue_script(
				'ha-bpmn-deactivate-dialog',
				HA_BPMN_URL . $js_file,
				[],
				self::get_asset_version( $js_file ),
				true
			);

			$settings = CPT::get_plugin_settings();

			wp_localize_script(
				'ha-bpmn-deactivate-dialog',
				'haBpmnDeactivateConfig',
				[
					'slug'           => 'ha-bpmn-manager',
					'pluginFile'     => plugin_basename( HA_BPMN_FILE ),
					'currentSetting' => ! empty( $settings['delete_data_on_uninstall'] ) ? '1' : '0',
					'ajaxUrl'        => admin_url( 'admin-ajax.php' ),
					'nonce'          => wp_create_nonce( 'ha_bpmn_deactivate_nonce' ),
					'action'         => 'ha_bpmn_save_uninstall_setting',
					'i18n'           => [
						'modalTitle'       => __( 'HA-BPMN-Manager: Deactivation & Data', 'ha-bpmn-manager' ),
						'closeBtn'         => __( 'Close', 'ha-bpmn-manager' ),
						'introText'        => __( 'You are about to deactivate <strong>HA-BPMN-Manager</strong>. Please choose what should happen to your diagrams and data if the plugin is later uninstalled:', 'ha-bpmn-manager' ),
						'keepTitle'        => __( 'Keep data in database', 'ha-bpmn-manager' ),
						'recommendedBadge' => __( 'Recommended', 'ha-bpmn-manager' ),
						'keepDesc'         => __( 'All BPMN diagrams, XML models, revisions, and settings remain safely stored in the database. Everything will be restored immediately if the plugin is reactivated.', 'ha-bpmn-manager' ),
						'deleteTitle'      => __( 'Remove all data upon uninstallation', 'ha-bpmn-manager' ),
						'dangerBadge'      => __( 'GDPR / Danger', 'ha-bpmn-manager' ),
						'deleteDesc'       => __( 'Warning: If you delete the plugin via WordPress after deactivation, all diagrams and settings will be permanently destroyed.', 'ha-bpmn-manager' ),
						'hintText'         => __( '💡 <strong>Note:</strong> You can also change this preference at any time in the <em>System Status</em> tab of the plugin settings.', 'ha-bpmn-manager' ),
						'cancelBtn'        => __( 'Cancel', 'ha-bpmn-manager' ),
						'confirmBtn'       => __( 'Save & Deactivate', 'ha-bpmn-manager' ),
						'savingText'       => __( 'Saving & deactivating…', 'ha-bpmn-manager' ),
					],
				]
			);
		}
	}
}
