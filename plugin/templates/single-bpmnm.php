<?php
/**
 * Single template for BPMN diagram Custom Post Type.
 *
 * This template can be overridden by copying it to your active theme
 * as single-bpmnm.php.
 *
 * @package HA_BPMN_Manager
 */

defined( 'ABSPATH' ) || exit;

( static function() {
	$settings       = \HA_BPMN\CPT::get_plugin_settings();
	$default_height = ! empty( $settings['frontend_default_height'] ) ? (int) $settings['frontend_default_height'] . 'px' : '600px';
	$is_block_theme = function_exists( 'wp_is_block_theme' ) && wp_is_block_theme();

	if ( $is_block_theme ) {
		?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
	<meta charset="<?php bloginfo( 'charset' ); ?>" />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
		<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
		<?php wp_body_open(); ?>
<div class="wp-site-blocks">
		<?php
		if ( function_exists( 'block_template_part' ) ) {
			block_template_part( 'header' );
		}
	} else {
		get_header();
	}
	?>

<main id="primary" class="site-main ha-bpmn-single-container">
	<?php
	while ( have_posts() ) :
		the_post();
		?>
		<article id="post-<?php the_ID(); ?>" <?php post_class( 'ha-bpmn-entry' ); ?>>
			<header class="entry-header">
				<h1 class="entry-title"><?php the_title(); ?></h1>
			</header>

			<div class="entry-content">
				<?php
				if ( post_password_required() ) {
					echo get_the_password_form(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
				} else {
					// Output the multi-instance diagram container
					echo \HA_BPMN\Renderer::instance()->render_diagram( get_the_ID(), $default_height, true ); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
				}
				?>
			</div>
		</article>
		<?php
	endwhile;
	?>
</main>

	<?php
	if ( $is_block_theme ) {
		if ( function_exists( 'block_template_part' ) ) {
			block_template_part( 'footer' );
		}
		?>
</div>
		<?php wp_footer(); ?>
</body>
</html>
		<?php
	} else {
		get_footer();
	}
} )();
