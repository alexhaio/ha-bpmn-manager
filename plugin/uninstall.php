<?php
/**
 * Uninstallation routine for HA-BPMN-Manager.
 *
 * Fired when the plugin is uninstalled via WordPress admin.
 *
 * SICHERHEIT: Standardmäßig sicher!
 * Alle BPMN-Diagramme, XML-Quelltexte, Revisionen und Einstellungen
 * bleiben standardmäßig in der Datenbank erhalten.
 * Nur wenn der Administrator dies vorab in den Plugin-Einstellungen unter
 * „Gefahrenzone: Deinstallation & Datenbereinigung“ explizit aktiviert hat,
 * werden Daten gelöscht.
 *
 * @package HA_BPMN_Manager
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

( static function() {
	$cleanup_site = static function() {
		$settings = get_option( 'ha_bpmn_settings' );

		// SICHERHEITSPRÜFUNG: Standardmäßig sicher!
		// Daten werden NUR gelöscht, wenn der Administrator dies zuvor explizit aktiviert hat.
		if ( empty( $settings ) || ! is_array( $settings ) || empty( $settings['delete_data_on_uninstall'] ) || '1' !== (string) $settings['delete_data_on_uninstall'] ) {
			return;
		}

		// 1. Plugin-Optionen löschen
		delete_option( 'ha_bpmn_settings' );
		delete_option( 'bpmn_module_settings' );
		delete_option( 'ha_bpmn_version' );

		// 2. Transients löschen
		delete_transient( 'ha_bpmn_admin_notices' );

		// 3. Diagramm-Posts und Revisionen in 50er-Batches löschen (verhindert Timeouts)
		$post_type = defined( 'HA_BPMN_POST_TYPE' ) ? HA_BPMN_POST_TYPE : 'bpmnm';
		do {
			$diagram_posts = get_posts(
				[
					'post_type'              => $post_type,
					'post_status'            => 'any',
					'numberposts'            => 50,
					'fields'                 => 'ids',
					'no_found_rows'          => true,
					'update_post_meta_cache' => false,
					'update_post_term_cache' => false,
				]
			);

			foreach ( $diagram_posts as $post_id ) {
				wp_delete_post( $post_id, true );
			}
		} while ( ! empty( $diagram_posts ) );

		// 4. Benutzer-Metabox-Sortierung bereinigen
		if ( function_exists( 'delete_metadata' ) ) {
			delete_metadata( 'user', 0, 'meta-box-order_' . $post_type, '', true );
		}
	};

	if ( function_exists( 'is_multisite' ) && is_multisite() && function_exists( 'get_sites' ) ) {
		$site_ids = get_sites( [ 'fields' => 'ids' ] );
		foreach ( $site_ids as $site_id ) {
			switch_to_blog( (int) $site_id );
			try {
				$cleanup_site();
			} finally {
				restore_current_blog();
			}
		}
	} else {
		$cleanup_site();
	}
} )();
