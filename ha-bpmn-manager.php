<?php
/**
 * Plugin Name: HA-BPMN-Manager
 * Plugin URI: https://seo-hacker.de
 * Description: A professional, easy-to-use WordPress plugin to design, model, and embed BPMN 2.0 workflows based on bpmn-js.
 * Version: 4.11.0
 * Author: Alexander Hacker
 * Author URI: https://seo-hacker.de
 * Text Domain: ha-bpmn-manager
 * Domain Path: /languages
 * Requires at least: 6.6
 * Requires PHP: 8.2
 * License: GPLv3 or later
 * License URI: https://www.gnu.org/licenses/gpl-3.0.html
 *
 * @package HA_BPMN_Manager
 * @author Alexander Hacker <alex@seo-hacker.de>
 * @copyright 2020-present Alexander Hacker
 * @license GPL-3.0-or-later
 */

defined( 'ABSPATH' ) || exit;

// Define primary plugin entry file
defined( 'HA_BPMN_FILE' ) || define( 'HA_BPMN_FILE', __FILE__ );

// Forward to the actual plugin entry point inside plugin/
$plugin_entry = __DIR__ . '/plugin/ha-bpmn-manager.php';
if ( file_exists( $plugin_entry ) ) {
	require_once $plugin_entry;
}
