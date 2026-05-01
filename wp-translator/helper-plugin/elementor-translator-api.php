<?php
/**
 * Plugin Name: Elementor Translator API (Temporary)
 * Description: One-shot REST API for the wp-translator CLI. Deactivate + delete after the translation run completes.
 * Version: 0.1.0
 * Author: wp-translator
 * Requires at least: 6.0
 * Requires PHP: 7.4
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

/**
 * Single-file REST API plugin for wp-translator CLI.
 *
 * All endpoints live under translator/v1.
 * Activation creates the translator_redirects table.
 * POST /redirects also writes an MU-plugin so redirects survive
 * plugin deletion (that is the entire point of the MU-plugin file).
 */
class Elementor_Translator_API {

    /** @var self|null */
    private static $instance = null;

    /**
     * Request-scoped flag used to suppress WP revision creation during
     * POST write handlers only. We hook wp_save_post_revision_post_has_changed
     * and return false while this flag is true.
     *
     * @var bool
     */
    private bool $suppress_revisions = false;

    // -------------------------------------------------------------------------
    // Bootstrap
    // -------------------------------------------------------------------------

    public static function get_instance(): self {
        if ( null === self::$instance ) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    private function __construct() {
        add_action( 'rest_api_init', [ $this, 'register_routes' ] );

        // Suppress revisions for the duration of any write request. The flag
        // is set inside each POST handler before touching wp_update_post().
        add_filter(
            'wp_save_post_revision_post_has_changed',
            [ $this, 'maybe_suppress_revision' ],
            10,
            1
        );
    }

    public function maybe_suppress_revision( bool $changed ): bool {
        if ( $this->suppress_revisions ) {
            return false;
        }
        return $changed;
    }

    private function start_suppress_revisions(): void {
        $this->suppress_revisions = true;
    }

    private function stop_suppress_revisions(): void {
        $this->suppress_revisions = false;
    }

    // -------------------------------------------------------------------------
    // Activation
    // -------------------------------------------------------------------------

    public static function on_activate(): void {
        global $wpdb;

        $charset_collate = $wpdb->get_charset_collate();
        $prefix          = $wpdb->prefix;

        $sql = "CREATE TABLE {$prefix}translator_redirects (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            from_url VARCHAR(2048) NOT NULL,
            to_url VARCHAR(2048) NOT NULL,
            status_code SMALLINT NOT NULL DEFAULT 301,
            created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_from (from_url(191))
        ) {$charset_collate};";

        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta( $sql );
    }

    // -------------------------------------------------------------------------
    // Route registration
    // -------------------------------------------------------------------------

    public function register_routes(): void {
        $ns = 'translator/v1';

        // --- Elementor -------------------------------------------------------
        register_rest_route( $ns, '/elementor/(?P<id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'elementor_get' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'elementor_post' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- Post core -------------------------------------------------------
        register_rest_route( $ns, '/post/(?P<id>\d+)/core', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'post_core_get' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'post_core_post' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- SEO meta --------------------------------------------------------
        register_rest_route( $ns, '/post/(?P<id>\d+)/seo', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'seo_get' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'seo_post' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- Media / attachments ---------------------------------------------
        register_rest_route( $ns, '/media/(?P<id>\d+)/alt', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'media_alt_get' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'media_alt_post' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- Taxonomy terms --------------------------------------------------
        register_rest_route( $ns, '/term/(?P<taxonomy>[\w-]+)/(?P<id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'term_get' ],
                'permission_callback' => [ $this, 'cap_manage_categories' ],
                'args'                => [
                    'taxonomy' => [ 'required' => true ],
                    'id'       => [ 'required' => true ],
                ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'term_post' ],
                'permission_callback' => [ $this, 'cap_manage_categories' ],
                'args'                => [
                    'taxonomy' => [ 'required' => true ],
                    'id'       => [ 'required' => true ],
                ],
            ],
        ] );

        // --- WooCommerce products list (IDs only) ----------------------------
        register_rest_route( $ns, '/woocommerce/products', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'wc_products_list' ],
                'permission_callback' => [ $this, 'cap_edit_post_generic' ],
            ],
        ] );

        // --- WooCommerce products --------------------------------------------
        register_rest_route( $ns, '/woocommerce/product/(?P<id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'wc_product_get' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'wc_product_post' ],
                'permission_callback' => [ $this, 'cap_edit_post' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- Menu items ------------------------------------------------------
        register_rest_route( $ns, '/menu-item/(?P<id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'menu_item_get' ],
                'permission_callback' => [ $this, 'cap_edit_theme_options' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'menu_item_post' ],
                'permission_callback' => [ $this, 'cap_edit_theme_options' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- Contact Form 7 --------------------------------------------------
        register_rest_route( $ns, '/cf7/list', [
            'methods'             => 'GET',
            'callback'            => [ $this, 'cf7_list' ],
            'permission_callback' => [ $this, 'cap_edit_post_generic' ],
        ] );

        register_rest_route( $ns, '/cf7/(?P<id>\d+)', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'cf7_get' ],
                'permission_callback' => [ $this, 'cap_edit_post_generic' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'cf7_post' ],
                'permission_callback' => [ $this, 'cap_edit_post_generic' ],
                'args'                => [ 'id' => [ 'required' => true ] ],
            ],
        ] );

        // --- Redirects -------------------------------------------------------
        register_rest_route( $ns, '/redirects', [
            [
                'methods'             => 'GET',
                'callback'            => [ $this, 'redirects_get' ],
                'permission_callback' => [ $this, 'cap_manage_options' ],
            ],
            [
                'methods'             => 'POST',
                'callback'            => [ $this, 'redirects_post' ],
                'permission_callback' => [ $this, 'cap_manage_options' ],
            ],
        ] );

        // --- Locale ----------------------------------------------------------
        register_rest_route( $ns, '/locale', [
            'methods'             => 'POST',
            'callback'            => [ $this, 'locale_post' ],
            'permission_callback' => [ $this, 'cap_manage_options' ],
        ] );

        // --- Inventory -------------------------------------------------------
        register_rest_route( $ns, '/inventory', [
            'methods'             => 'GET',
            'callback'            => [ $this, 'inventory_get' ],
            'permission_callback' => [ $this, 'cap_manage_options' ],
        ] );

        // --- Server limits ---------------------------------------------------
        register_rest_route( $ns, '/server-limits', [
            'methods'             => 'GET',
            'callback'            => [ $this, 'server_limits_get' ],
            'permission_callback' => [ $this, 'cap_manage_options' ],
        ] );
    }

    // -------------------------------------------------------------------------
    // Permission callbacks
    // -------------------------------------------------------------------------

    /** Checks edit_post capability for the specific post in the route. */
    public function cap_edit_post( WP_REST_Request $request ): bool {
        $id = (int) $request->get_param( 'id' );
        return current_user_can( 'edit_post', $id );
    }

    /** Generic edit_posts capability (used for CF7 list + CF7 by id). */
    public function cap_edit_post_generic(): bool {
        return current_user_can( 'edit_posts' );
    }

    public function cap_manage_categories(): bool {
        return current_user_can( 'manage_categories' );
    }

    /** edit_theme_options covers nav menu management. */
    public function cap_edit_theme_options(): bool {
        return current_user_can( 'edit_theme_options' );
    }

    public function cap_manage_options(): bool {
        return current_user_can( 'manage_options' );
    }

    // -------------------------------------------------------------------------
    // Shared helpers
    // -------------------------------------------------------------------------

    /**
     * Return a 404 WP_Error when a post is not found or verify it exists.
     * Returns the WP_Post on success, WP_Error on failure.
     *
     * @param int $id
     * @return WP_Post|WP_Error
     */
    private function get_post_or_404( int $id ) {
        $post = get_post( $id );
        if ( ! $post instanceof WP_Post ) {
            return new WP_Error(
                'not_found',
                sprintf( 'Post %d not found.', $id ),
                [ 'status' => 404 ]
            );
        }
        return $post;
    }

    // -------------------------------------------------------------------------
    // Elementor handlers
    // -------------------------------------------------------------------------

    public function elementor_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $raw = get_post_meta( $id, '_elementor_data', true );
        if ( $raw === '' || $raw === false ) {
            return new WP_Error(
                'not_found',
                sprintf( 'No _elementor_data meta for post %d.', $id ),
                [ 'status' => 404 ]
            );
        }

        $decoded = json_decode( $raw, true );

        return rest_ensure_response( [
            'post_id'        => $id,
            'post_type'      => $post->post_type,
            'elementor_data' => $decoded,
        ] );
    }

    public function elementor_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body = $request->get_json_params();
        if ( ! isset( $body['elementor_data'] ) ) {
            return new WP_Error(
                'bad_request',
                'Missing elementor_data in request body.',
                [ 'status' => 400 ]
            );
        }

        $data    = $body['elementor_data'];
        $encoded = wp_slash(
            json_encode( $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES )
        );

        update_post_meta( $id, '_elementor_data', $encoded );

        // Clear Elementor CSS cache so the frontend reflects changes immediately.
        if ( class_exists( '\\Elementor\\Plugin' ) ) {
            \Elementor\Plugin::$instance->files_manager->clear_cache();
        } else {
            delete_post_meta( $id, '_elementor_css' );
        }

        return rest_ensure_response( [ 'updated' => true, 'post_id' => $id ] );
    }

    // -------------------------------------------------------------------------
    // Post core handlers
    // -------------------------------------------------------------------------

    public function post_core_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        return rest_ensure_response( [
            'post_title'   => $post->post_title,
            'post_excerpt' => $post->post_excerpt,
            'post_content' => $post->post_content,
            'post_name'    => $post->post_name,
            'post_type'    => $post->post_type,
        ] );
    }

    public function post_core_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body    = $request->get_json_params() ?? [];
        $allowed = [ 'post_title', 'post_excerpt', 'post_content', 'post_name' ];
        $update  = [ 'ID' => $id ];

        foreach ( $allowed as $field ) {
            if ( isset( $body[ $field ] ) ) {
                if ( $field === 'post_content' || $field === 'post_excerpt' ) {
                    $update[ $field ] = wp_kses_post( $body[ $field ] );
                } else {
                    $update[ $field ] = sanitize_text_field( $body[ $field ] );
                }
            }
        }

        if ( count( $update ) === 1 ) {
            return new WP_Error(
                'bad_request',
                'No valid fields provided.',
                [ 'status' => 400 ]
            );
        }

        $this->start_suppress_revisions();
        $result = wp_update_post( $update, true );
        $this->stop_suppress_revisions();

        if ( is_wp_error( $result ) ) {
            return $result;
        }

        $updated = get_post( $id );
        return rest_ensure_response( [
            'post_title'   => $updated->post_title,
            'post_excerpt' => $updated->post_excerpt,
            'post_content' => $updated->post_content,
            'post_name'    => $updated->post_name,
            'post_type'    => $updated->post_type,
        ] );
    }

    // -------------------------------------------------------------------------
    // SEO meta handlers
    // -------------------------------------------------------------------------

    /** Detect which SEO provider is active for this post. */
    private function detect_seo_provider( int $id ): string {
        global $wpdb;

        if ( get_post_meta( $id, '_yoast_wpseo_title', true ) !== ''
            || get_post_meta( $id, '_yoast_wpseo_metadesc', true ) !== ''
            || get_post_meta( $id, '_yoast_wpseo_focuskw', true ) !== ''
        ) {
            return 'yoast';
        }

        if ( get_post_meta( $id, 'rank_math_title', true ) !== ''
            || get_post_meta( $id, 'rank_math_description', true ) !== ''
        ) {
            return 'rankmath';
        }

        // AIOSEO uses a custom table; check existence gracefully.
        $table = $wpdb->prefix . 'aioseo_posts';
        // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
        $exists = $wpdb->get_var( "SHOW TABLES LIKE '{$table}'" );
        if ( $exists ) {
            // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
            $row = $wpdb->get_row( $wpdb->prepare(
                "SELECT * FROM {$table} WHERE post_id = %d LIMIT 1",
                $id
            ) );
            if ( $row ) {
                return 'aioseo';
            }
        }

        return 'none';
    }

    private function read_seo_meta( int $id, string $provider ): array {
        global $wpdb;

        switch ( $provider ) {
            case 'yoast':
                return [
                    'provider'       => 'yoast',
                    'title'          => (string) get_post_meta( $id, '_yoast_wpseo_title', true ),
                    'description'    => (string) get_post_meta( $id, '_yoast_wpseo_metadesc', true ),
                    'focus_keyword'  => (string) get_post_meta( $id, '_yoast_wpseo_focuskw', true ),
                    'og_title'       => (string) get_post_meta( $id, '_yoast_wpseo_opengraph-title', true ),
                    'og_description' => (string) get_post_meta( $id, '_yoast_wpseo_opengraph-description', true ),
                ];

            case 'rankmath':
                return [
                    'provider'       => 'rankmath',
                    'title'          => (string) get_post_meta( $id, 'rank_math_title', true ),
                    'description'    => (string) get_post_meta( $id, 'rank_math_description', true ),
                    'focus_keyword'  => (string) get_post_meta( $id, 'rank_math_focus_keyword', true ),
                    'og_title'       => (string) get_post_meta( $id, 'rank_math_og_title', true ),
                    'og_description' => (string) get_post_meta( $id, 'rank_math_og_description', true ),
                ];

            case 'aioseo':
                $table = $wpdb->prefix . 'aioseo_posts';
                // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
                $row = $wpdb->get_row( $wpdb->prepare(
                    "SELECT * FROM {$table} WHERE post_id = %d LIMIT 1",
                    $id
                ) );
                return [
                    'provider'       => 'aioseo',
                    'title'          => $row ? (string) $row->title : '',
                    'description'    => $row ? (string) $row->description : '',
                    'focus_keyword'  => $row ? (string) $row->keyphrases : '',
                    'og_title'       => $row ? (string) $row->og_title : '',
                    'og_description' => $row ? (string) $row->og_description : '',
                ];

            default:
                return [
                    'provider'       => 'none',
                    'title'          => '',
                    'description'    => '',
                    'focus_keyword'  => '',
                    'og_title'       => '',
                    'og_description' => '',
                ];
        }
    }

    public function seo_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $provider = $this->detect_seo_provider( $id );
        return rest_ensure_response( $this->read_seo_meta( $id, $provider ) );
    }

    public function seo_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body     = $request->get_json_params() ?? [];
        $provider = isset( $body['provider'] )
            ? sanitize_text_field( $body['provider'] )
            : $this->detect_seo_provider( $id );

        switch ( $provider ) {
            case 'yoast':
                $map = [
                    'title'          => '_yoast_wpseo_title',
                    'description'    => '_yoast_wpseo_metadesc',
                    'focus_keyword'  => '_yoast_wpseo_focuskw',
                    'og_title'       => '_yoast_wpseo_opengraph-title',
                    'og_description' => '_yoast_wpseo_opengraph-description',
                ];
                foreach ( $map as $field => $meta_key ) {
                    if ( isset( $body[ $field ] ) ) {
                        update_post_meta( $id, $meta_key, sanitize_text_field( $body[ $field ] ) );
                    }
                }
                break;

            case 'rankmath':
                $map = [
                    'title'          => 'rank_math_title',
                    'description'    => 'rank_math_description',
                    'focus_keyword'  => 'rank_math_focus_keyword',
                    'og_title'       => 'rank_math_og_title',
                    'og_description' => 'rank_math_og_description',
                ];
                foreach ( $map as $field => $meta_key ) {
                    if ( isset( $body[ $field ] ) ) {
                        update_post_meta( $id, $meta_key, sanitize_text_field( $body[ $field ] ) );
                    }
                }
                break;

            default:
                // For 'aioseo' or 'none', no write support in this thin helper.
                return new WP_Error(
                    'bad_request',
                    sprintf( 'SEO provider "%s" write not supported via this endpoint.', $provider ),
                    [ 'status' => 400 ]
                );
        }

        return rest_ensure_response( $this->read_seo_meta( $id, $provider ) );
    }

    // -------------------------------------------------------------------------
    // Media / attachment alt handlers
    // -------------------------------------------------------------------------

    public function media_alt_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        return rest_ensure_response( [
            'alt'         => (string) get_post_meta( $id, '_wp_attachment_image_alt', true ),
            'title'       => $post->post_title,
            // WP stores attachment caption in post_excerpt, description in post_content.
            'caption'     => $post->post_excerpt,
            'description' => $post->post_content,
        ] );
    }

    public function media_alt_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body   = $request->get_json_params() ?? [];
        $update = [ 'ID' => $id ];

        if ( isset( $body['alt'] ) ) {
            update_post_meta( $id, '_wp_attachment_image_alt', sanitize_text_field( $body['alt'] ) );
        }
        if ( isset( $body['title'] ) ) {
            $update['post_title'] = sanitize_text_field( $body['title'] );
        }
        if ( isset( $body['caption'] ) ) {
            $update['post_excerpt'] = sanitize_text_field( $body['caption'] );
        }
        if ( isset( $body['description'] ) ) {
            $update['post_content'] = wp_kses_post( $body['description'] );
        }

        if ( count( $update ) > 1 ) {
            $this->start_suppress_revisions();
            wp_update_post( $update );
            $this->stop_suppress_revisions();
        }

        $updated = get_post( $id );
        return rest_ensure_response( [
            'alt'         => (string) get_post_meta( $id, '_wp_attachment_image_alt', true ),
            'title'       => $updated->post_title,
            'caption'     => $updated->post_excerpt,
            'description' => $updated->post_content,
        ] );
    }

    // -------------------------------------------------------------------------
    // Taxonomy term handlers
    // -------------------------------------------------------------------------

    public function term_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id       = (int) $request->get_param( 'id' );
        $taxonomy = sanitize_text_field( $request->get_param( 'taxonomy' ) );
        $term     = get_term( $id, $taxonomy );

        if ( is_wp_error( $term ) || ! $term instanceof WP_Term ) {
            return new WP_Error(
                'not_found',
                sprintf( 'Term %d in taxonomy "%s" not found.', $id, $taxonomy ),
                [ 'status' => 404 ]
            );
        }

        return rest_ensure_response( [
            'name'        => $term->name,
            'slug'        => $term->slug,
            'description' => $term->description,
        ] );
    }

    public function term_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id       = (int) $request->get_param( 'id' );
        $taxonomy = sanitize_text_field( $request->get_param( 'taxonomy' ) );
        $term     = get_term( $id, $taxonomy );

        if ( is_wp_error( $term ) || ! $term instanceof WP_Term ) {
            return new WP_Error(
                'not_found',
                sprintf( 'Term %d in taxonomy "%s" not found.', $id, $taxonomy ),
                [ 'status' => 404 ]
            );
        }

        $body = $request->get_json_params() ?? [];
        $args = [];

        if ( isset( $body['name'] ) ) {
            $args['name'] = sanitize_text_field( $body['name'] );
        }
        if ( isset( $body['slug'] ) ) {
            $args['slug'] = sanitize_text_field( $body['slug'] );
        }
        if ( isset( $body['description'] ) ) {
            $args['description'] = wp_kses_post( $body['description'] );
        }

        $result = wp_update_term( $id, $taxonomy, $args );

        if ( is_wp_error( $result ) ) {
            // slug collision: wp_update_term returns a specific error code.
            if ( $result->get_error_code() === 'duplicate_term_slug' ) {
                $slug         = $args['slug'] ?? '';
                $conflict     = get_term_by( 'slug', $slug, $taxonomy );
                $conflict_data = $conflict instanceof WP_Term
                    ? [ 'id' => $conflict->term_id, 'name' => $conflict->name, 'slug' => $conflict->slug ]
                    : null;

                return new WP_Error(
                    'slug_conflict',
                    sprintf( 'Slug "%s" already exists in taxonomy "%s".', $slug, $taxonomy ),
                    [ 'status' => 409, 'conflict' => $conflict_data ]
                );
            }
            return $result;
        }

        $updated = get_term( $id, $taxonomy );
        return rest_ensure_response( [
            'name'        => $updated->name,
            'slug'        => $updated->slug,
            'description' => $updated->description,
        ] );
    }

    // -------------------------------------------------------------------------
    // WooCommerce product handlers
    // -------------------------------------------------------------------------

    public function wc_products_list( WP_REST_Request $request ): WP_REST_Response {
        $posts = get_posts( [
            'post_type'      => 'product',
            'posts_per_page' => -1,
            'post_status'    => [ 'publish', 'draft', 'pending', 'private' ],
            'orderby'        => 'ID',
            'order'          => 'ASC',
        ] );

        $result = array_map( static function ( WP_Post $p ) {
            return [
                'id'    => $p->ID,
                'title' => get_the_title( $p ),
                'slug'  => $p->post_name,
                'type'  => 'product',
            ];
        }, $posts );

        return rest_ensure_response( $result );
    }

    public function wc_product_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        if ( function_exists( 'wc_get_product' ) ) {
            $product = wc_get_product( $id );
            if ( ! $product ) {
                return new WP_Error(
                    'not_found',
                    sprintf( 'WC product %d not found.', $id ),
                    [ 'status' => 404 ]
                );
            }

            $attributes = [];
            foreach ( $product->get_attributes() as $attribute ) {
                if ( $attribute->is_taxonomy() ) {
                    $taxonomy = $attribute->get_name();
                    $terms    = wc_get_product_terms( $id, $taxonomy, [ 'fields' => 'all' ] );
                    $options  = array_map( static function ( WP_Term $t ) {
                        return [ 'id' => $t->term_id, 'name' => $t->name, 'slug' => $t->slug ];
                    }, $terms );

                    $attributes[] = [
                        'taxonomy' => $taxonomy,
                        'name'     => wc_attribute_label( $taxonomy ),
                        'options'  => $options,
                    ];
                }
            }

            return rest_ensure_response( [
                'name'              => $product->get_name(),
                'slug'              => $product->get_slug(),
                'description'       => $product->get_description(),
                'short_description' => $product->get_short_description(),
                'purchase_note'     => $product->get_purchase_note(),
                'attributes'        => $attributes,
            ] );
        }

        // Fallback when WooCommerce is not loaded.
        return rest_ensure_response( [
            'name'              => $post->post_title,
            'slug'              => $post->post_name,
            'description'       => $post->post_content,
            'short_description' => $post->post_excerpt,
            'purchase_note'     => (string) get_post_meta( $id, '_purchase_note', true ),
            'attributes'        => [],
        ] );
    }

    public function wc_product_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body   = $request->get_json_params() ?? [];
        $update = [ 'ID' => $id ];

        if ( isset( $body['name'] ) ) {
            $update['post_title'] = sanitize_text_field( $body['name'] );
        }
        if ( isset( $body['slug'] ) ) {
            $update['post_name'] = sanitize_text_field( $body['slug'] );
        }
        if ( isset( $body['description'] ) ) {
            $update['post_content'] = wp_kses_post( $body['description'] );
        }
        if ( isset( $body['short_description'] ) ) {
            $update['post_excerpt'] = wp_kses_post( $body['short_description'] );
        }
        if ( isset( $body['purchase_note'] ) ) {
            update_post_meta( $id, '_purchase_note', sanitize_text_field( $body['purchase_note'] ) );
        }

        if ( count( $update ) > 1 ) {
            $this->start_suppress_revisions();
            wp_update_post( $update );
            $this->stop_suppress_revisions();
        }

        return $this->wc_product_get( $request );
    }

    // -------------------------------------------------------------------------
    // Menu item handlers
    // -------------------------------------------------------------------------

    public function menu_item_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        return rest_ensure_response( [
            'title'       => $post->post_title,
            'attr_title'  => (string) get_post_meta( $id, '_menu_item_attr_title', true ),
            'description' => (string) get_post_meta( $id, '_menu_item_description', true ),
            'type'        => (string) get_post_meta( $id, '_menu_item_type', true ),
            'object_id'   => (int)    get_post_meta( $id, '_menu_item_object_id', true ),
            'url'         => (string) get_post_meta( $id, '_menu_item_url', true ),
        ] );
    }

    public function menu_item_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body   = $request->get_json_params() ?? [];
        $update = [ 'ID' => $id ];

        if ( isset( $body['title'] ) ) {
            $update['post_title'] = sanitize_text_field( $body['title'] );
        }
        if ( isset( $body['attr_title'] ) ) {
            update_post_meta( $id, '_menu_item_attr_title', sanitize_text_field( $body['attr_title'] ) );
        }
        if ( isset( $body['description'] ) ) {
            update_post_meta( $id, '_menu_item_description', sanitize_text_field( $body['description'] ) );
        }

        if ( count( $update ) > 1 ) {
            $this->start_suppress_revisions();
            wp_update_post( $update );
            $this->stop_suppress_revisions();
        }

        return $this->menu_item_get( $request );
    }

    // -------------------------------------------------------------------------
    // Contact Form 7 handlers
    //
    // CF7 stores _mail and _mail_2 as PHP-serialized arrays, NOT JSON.
    // We must use serialize()/unserialize() — not json_encode/decode — or CF7
    // will silently discard the mail settings on next save.
    // -------------------------------------------------------------------------

    public function cf7_list( WP_REST_Request $request ): WP_REST_Response {
        $posts = get_posts( [
            'post_type'      => 'wpcf7_contact_form',
            'posts_per_page' => -1,
            'post_status'    => 'publish',
        ] );

        $result = array_map( static function ( WP_Post $p ) {
            return [ 'id' => $p->ID, 'title' => $p->post_title ];
        }, $posts );

        return rest_ensure_response( $result );
    }

    public function cf7_get( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $mail_raw   = get_post_meta( $id, '_mail', true );
        $mail2_raw  = get_post_meta( $id, '_mail_2', true );
        $msgs_raw   = get_post_meta( $id, '_messages', true );

        // CF7 meta is PHP-serialized; unserialize returns false on failure.
        $mail   = $mail_raw   ? @unserialize( $mail_raw )  : null;
        $mail2  = $mail2_raw  ? @unserialize( $mail2_raw ) : null;
        $msgs   = $msgs_raw   ? @unserialize( $msgs_raw )  : null;

        return rest_ensure_response( [
            'id'       => $id,
            'title'    => $post->post_title,
            'form'     => $post->post_content,
            'mail'     => $mail,
            'mail_2'   => $mail2,
            'messages' => $msgs,
        ] );
    }

    public function cf7_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $id   = (int) $request->get_param( 'id' );
        $post = $this->get_post_or_404( $id );
        if ( is_wp_error( $post ) ) {
            return $post;
        }

        $body   = $request->get_json_params() ?? [];
        $update = [ 'ID' => $id ];

        if ( isset( $body['title'] ) ) {
            $update['post_title'] = sanitize_text_field( $body['title'] );
        }
        if ( isset( $body['form'] ) ) {
            // CF7 form template stored as post_content.
            $update['post_content'] = wp_kses_post( $body['form'] );
        }

        if ( count( $update ) > 1 ) {
            $this->start_suppress_revisions();
            wp_update_post( $update );
            $this->stop_suppress_revisions();
        }

        // CF7 _mail/_mail_2/_messages must be re-serialized with PHP serialize().
        if ( isset( $body['mail'] ) ) {
            update_post_meta( $id, '_mail', serialize( $body['mail'] ) );
        }
        if ( isset( $body['mail_2'] ) ) {
            update_post_meta( $id, '_mail_2', serialize( $body['mail_2'] ) );
        }
        if ( isset( $body['messages'] ) ) {
            update_post_meta( $id, '_messages', serialize( $body['messages'] ) );
        }

        return $this->cf7_get( $request );
    }

    // -------------------------------------------------------------------------
    // Redirects handlers
    // -------------------------------------------------------------------------

    public function redirects_get( WP_REST_Request $request ): WP_REST_Response {
        global $wpdb;

        $table = $wpdb->prefix . 'translator_redirects';
        // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
        $rows  = $wpdb->get_results( "SELECT * FROM {$table} ORDER BY id ASC", ARRAY_A );

        return rest_ensure_response( $rows ?: [] );
    }

    public function redirects_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        global $wpdb;

        $body  = $request->get_json_params() ?? [];
        $rules = $body['rules'] ?? null;
        $mode  = isset( $body['mode'] ) ? sanitize_text_field( $body['mode'] ) : 'db';

        if ( ! is_array( $rules ) || empty( $rules ) ) {
            return new WP_Error(
                'bad_request',
                'Request body must contain a non-empty "rules" array.',
                [ 'status' => 400 ]
            );
        }

        $table = $wpdb->prefix . 'translator_redirects';

        foreach ( $rules as $rule ) {
            $from        = isset( $rule['from'] )        ? sanitize_text_field( $rule['from'] )        : '';
            $to          = isset( $rule['to'] )          ? sanitize_text_field( $rule['to'] )          : '';
            $status_code = isset( $rule['status_code'] ) ? (int) $rule['status_code']                  : 301;

            if ( $from === '' || $to === '' ) {
                continue;
            }

            // phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared
            $wpdb->query( $wpdb->prepare(
                "INSERT INTO {$table} (from_url, to_url, status_code)
                 VALUES (%s, %s, %d)
                 ON DUPLICATE KEY UPDATE to_url = VALUES(to_url), status_code = VALUES(status_code)",
                $from,
                $to,
                $status_code
            ) );
        }

        if ( $mode === 'htaccess' ) {
            $htaccess = get_home_path() . '.htaccess';
            if ( ! is_writable( $htaccess ) ) {
                return new WP_Error(
                    'server_error',
                    '.htaccess is not writable.',
                    [ 'status' => 500 ]
                );
            }

            $lines = [];
            foreach ( $rules as $rule ) {
                $from        = sanitize_text_field( $rule['from'] ?? '' );
                $to          = sanitize_text_field( $rule['to'] ?? '' );
                $status_code = (int) ( $rule['status_code'] ?? 301 );

                if ( $from === '' || $to === '' ) {
                    continue;
                }

                $lines[] = sprintf(
                    'Redirect %d %s %s',
                    $status_code,
                    $from,
                    $to
                );
            }

            insert_with_markers( $htaccess, 'translator-redirects', $lines );
        }

        // Always write the MU-plugin so redirects survive helper-plugin deletion.
        $this->write_redirects_mu_plugin();

        return rest_ensure_response( [ 'inserted' => count( $rules ) ] );
    }

    /**
     * Write a self-contained MU-plugin that handles redirects by querying
     * the redirects table directly. This ensures redirects continue to work
     * even after this helper plugin is deactivated and deleted.
     */
    private function write_redirects_mu_plugin(): void {
        global $wpdb;

        $mu_dir  = WP_CONTENT_DIR . '/mu-plugins';
        $mu_file = $mu_dir . '/translator-redirects.php';

        // Replace __PREFIX__ placeholder with the actual DB prefix at write time.
        $prefix = $wpdb->prefix;

        $content = <<<'PHP'
<?php
/**
 * Plugin Name: Translator Redirects (auto-generated)
 * Description: Handles redirects inserted by the Elementor Translator API helper plugin.
 */

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

add_action( 'template_redirect', static function () {
    global $wpdb;

    $table = '__PREFIX__translator_redirects';

    // Bail early if the table does not exist yet.
    if ( ! $wpdb->get_var( "SHOW TABLES LIKE '{$table}'" ) ) {
        return;
    }

    $request_uri = isset( $_SERVER['REQUEST_URI'] )
        ? strtok( sanitize_text_field( wp_unslash( $_SERVER['REQUEST_URI'] ) ), '?' )
        : '';

    if ( $request_uri === '' ) {
        return;
    }

    $row = $wpdb->get_row(
        $wpdb->prepare(
            "SELECT to_url, status_code FROM {$table} WHERE from_url = %s LIMIT 1",
            $request_uri
        )
    );

    if ( $row ) {
        wp_redirect( $row->to_url, (int) $row->status_code );
        exit;
    }
}, 1 );
PHP;

        $content = str_replace( '__PREFIX__', $prefix, $content );

        if ( ! is_dir( $mu_dir ) ) {
            wp_mkdir_p( $mu_dir );
        }

        // Idempotent: skip write if file already has the same content.
        if ( file_exists( $mu_file ) && file_get_contents( $mu_file ) === $content ) {
            return;
        }

        file_put_contents( $mu_file, $content );
    }

    // -------------------------------------------------------------------------
    // Locale handler
    // -------------------------------------------------------------------------

    public function locale_post( WP_REST_Request $request ): WP_REST_Response|WP_Error {
        $body   = $request->get_json_params() ?? [];
        $locale = isset( $body['locale'] ) ? sanitize_text_field( $body['locale'] ) : '';

        $allowed = [ 'fr_FR', 'pl_PL' ];
        if ( ! in_array( $locale, $allowed, true ) ) {
            return new WP_Error(
                'bad_request',
                sprintf(
                    'Locale "%s" is not in the allowlist. Allowed: %s',
                    $locale,
                    implode( ', ', $allowed )
                ),
                [ 'status' => 400 ]
            );
        }

        update_option( 'WPLANG', $locale );

        return rest_ensure_response( [ 'locale' => $locale, 'updated' => true ] );
    }

    // -------------------------------------------------------------------------
    // Inventory handler
    // -------------------------------------------------------------------------

    public function inventory_get( WP_REST_Request $request ): WP_REST_Response {
        global $wpdb;

        // Post types: published counts for all public post types
        // (excluding internal ones like attachment, revision, etc.)
        $skip_post_types = [ 'attachment', 'revision', 'nav_menu_item', 'custom_css', 'customize_changeset', 'oembed_cache', 'user_request', 'wp_block', 'wp_template', 'wp_template_part', 'wp_global_styles', 'wp_navigation' ];

        $post_type_counts = [];
        foreach ( get_post_types( [ 'public' => true ] ) as $type ) {
            if ( in_array( $type, $skip_post_types, true ) ) {
                continue;
            }
            $counts = wp_count_posts( $type );
            if ( $counts && isset( $counts->publish ) ) {
                $post_type_counts[ $type ] = (int) $counts->publish;
            }
        }

        // Taxonomy term counts for public taxonomies.
        $taxonomy_counts = [];
        foreach ( get_taxonomies( [ 'public' => true ] ) as $tax ) {
            $count = wp_count_terms( [ 'taxonomy' => $tax, 'hide_empty' => false ] );
            if ( ! is_wp_error( $count ) ) {
                $taxonomy_counts[ $tax ] = (int) $count;
            }
        }

        // CF7 forms.
        $cf7_count = 0;
        $cf7_posts = wp_count_posts( 'wpcf7_contact_form' );
        if ( $cf7_posts && isset( $cf7_posts->publish ) ) {
            $cf7_count = (int) $cf7_posts->publish;
        }

        // Menu items.
        $menu_count  = 0;
        $menu_counts = wp_count_posts( 'nav_menu_item' );
        if ( $menu_counts && isset( $menu_counts->publish ) ) {
            $menu_count = (int) $menu_counts->publish;
        }

        // Attachments with non-empty alt text.
        $media_with_alt = (int) $wpdb->get_var(
            "SELECT COUNT(DISTINCT p.ID)
               FROM {$wpdb->posts} p
               JOIN {$wpdb->postmeta} pm ON pm.post_id = p.ID
              WHERE p.post_type = 'attachment'
                AND pm.meta_key = '_wp_attachment_image_alt'
                AND pm.meta_value != ''"
        );

        // Posts with non-empty Elementor data.
        $elementor_pages = (int) $wpdb->get_var(
            "SELECT COUNT(DISTINCT post_id)
               FROM {$wpdb->postmeta}
              WHERE meta_key = '_elementor_data'
                AND meta_value != ''
                AND meta_value != 'null'
                AND meta_value != '[]'"
        );

        return rest_ensure_response( [
            'post_types'     => $post_type_counts,
            'taxonomies'     => $taxonomy_counts,
            'cf7_forms'      => $cf7_count,
            'menu_items'     => $menu_count,
            'media_with_alt' => $media_with_alt,
            'elementor_pages' => $elementor_pages,
        ] );
    }

    // -------------------------------------------------------------------------
    // Server limits handler
    // -------------------------------------------------------------------------

    public function server_limits_get( WP_REST_Request $request ): WP_REST_Response {
        return rest_ensure_response( [
            'post_max_size'       => ini_get( 'post_max_size' ),
            'upload_max_filesize' => ini_get( 'upload_max_filesize' ),
            'max_execution_time'  => (int) ini_get( 'max_execution_time' ),
            'memory_limit'        => ini_get( 'memory_limit' ),
            'php_version'         => PHP_VERSION,
            'wp_version'          => get_bloginfo( 'version' ),
        ] );
    }
}

// Bootstrap singleton on plugins_loaded so WP is fully initialized.
add_action( 'plugins_loaded', static function () {
    Elementor_Translator_API::get_instance();
} );

register_activation_hook( __FILE__, [ Elementor_Translator_API::class, 'on_activate' ] );
