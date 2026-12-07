<?php
/**
 * Main Plugin Orchestrator for HA-BPMN-Manager.
 *
 * @package HA_BPMN_Manager
 */

namespace HA_BPMN;

defined( 'ABSPATH' ) || exit;

/**
 * Main plugin singleton orchestrating all modules and components.
 */
class Manager {

	/**
	 * Instance of this class.
	 *
	 * @var Manager|null
	 */
	private static $instance = null;

	/**
	 * Returns the singleton instance.
	 *
	 * @return Manager
	 */
	public static function instance() {
		if ( null === self::$instance ) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Constructor. Initializes modules and core hooks.
	 */
	private function __construct() {
		// Internationalization (WP 6.6+ JIT translation directory resolution)
		add_filter( 'lang_dir_for_domain', [ $this, 'filter_lang_dir_for_domain' ], 10, 2 );

		// REST API Routes
		add_action( 'rest_api_init', [ '\HA_BPMN\Rest', 'register_routes' ] );

		// Initialize sub-controllers
		Assets::instance();
		CPT::instance();
		Renderer::instance();
		Gutenberg::instance();
		Updater::instance();
		Achievements::init();
	}

	/**
	 * Point WordPress's JIT translation loader to the bundled languages directory.
	 *
	 * @param string|false $path   Current language directory path.
	 * @param string       $domain Text domain being loaded.
	 * @return string|false
	 */
	public function filter_lang_dir_for_domain( $path, $domain ) {
		if ( 'ha-bpmn-manager' === $domain ) {
			return trailingslashit( HA_BPMN_PATH ) . 'languages/';
		}
		return $path;
	}
}
