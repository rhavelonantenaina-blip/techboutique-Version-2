package mg.techboutique.app;

import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.content.Intent;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Build;

import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONException;

import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public class MainActivity extends AppCompatActivity {
    private final ApiClient apiClient = new ApiClient();
    private final ImageLoader imageLoader = new ImageLoader();

    private TextView statusText;
    private TextView productCount;
    private LinearLayout storesContainer;
    private LinearLayout productsContainer;
    private Button refreshButton;
    private EditText searchInput;
    private TextView filterAll;
    private TextView filterPromotions;
    private TextView filterLowest;
    private CatalogSnapshotParser.CatalogSummary currentSummary;
    private SessionStore sessionStore;
    private CartManager cartManager;
    private String pendingProductId;
    private String filterMode = "all";
    private boolean showingDetail;
    private boolean darkMode;
    private TextView themeToggle;
    private TextView connectivityText;
    private View connectivityIndicator;
    private LinearLayout suggestionsContainer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        sessionStore = new SessionStore(this);
        cartManager = new CartManager(sessionStore);
        apiClient.setBearerToken(sessionStore.getToken());
        darkMode = sessionStore.getDarkMode();
        applyTheme(darkMode);
        pendingProductId = getIntent().getStringExtra("productId");
        showHome();
        loadCatalog();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        pendingProductId = intent.getStringExtra("productId");
        showHome();
        if (currentSummary != null && pendingProductId != null) {
            showProductById(pendingProductId);
        }
    }

    private void showHome() {
        showingDetail = false;
        setContentView(R.layout.activity_main);
        bindHome();
        if (currentSummary != null) {
            renderCatalog(currentSummary);
        }
    }

    private void bindHome() {
        statusText = findViewById(R.id.status_text);
        productCount = findViewById(R.id.product_count);
        storesContainer = findViewById(R.id.stores_container);
        productsContainer = findViewById(R.id.products_container);
        refreshButton = findViewById(R.id.refresh_button);
        searchInput = findViewById(R.id.search_input);
        filterAll = findViewById(R.id.filter_all);
        filterPromotions = findViewById(R.id.filter_promotions);
        filterLowest = findViewById(R.id.filter_lowest);
        TextView location = findViewById(R.id.location_text);
        TextView changeLocation = findViewById(R.id.change_location_button);
        TextView avatar = findViewById(R.id.avatar_button);
        TextView cart = findViewById(R.id.cart_button);
        TextView navHome = findViewById(R.id.nav_home);
        TextView navCatalog = findViewById(R.id.nav_catalog);
        TextView navStores = findViewById(R.id.nav_stores);
        TextView navB2B = findViewById(R.id.nav_b2b);
        TextView navAccount = findViewById(R.id.nav_account);
        themeToggle = findViewById(R.id.theme_toggle);
        connectivityText = findViewById(R.id.connectivity_text);
        connectivityIndicator = findViewById(R.id.connectivity_indicator);
        suggestionsContainer = findViewById(R.id.suggestions_container);
        updateConnectivity();

        location.setText(sessionStore.getLocation());
        changeLocation.setOnClickListener(view -> startFeature("location"));
        avatar.setOnClickListener(view -> startFeature("account"));
        cart.setOnClickListener(view -> startFeature("cart"));
        themeToggle.setText(darkMode ? "☀" : "☾");
        themeToggle.setOnClickListener(view -> {
            darkMode = !darkMode;
            sessionStore.setDarkMode(darkMode);
            applyTheme(darkMode);
            themeToggle.setText(darkMode ? "☀" : "☾");
            recreate();
        });
        TextView notificationsBell = findViewById(R.id.notifications_bell);
        TextView notificationsBadge = findViewById(R.id.notifications_badge);
        int notifCount = sessionStore.getNotificationCount();
        notificationsBadge.setText(String.valueOf(notifCount));
        notificationsBadge.setVisibility(notifCount > 0 ? View.VISIBLE : View.GONE);
        notificationsBell.setOnClickListener(view -> startFeature("notifications"));
        navHome.setOnClickListener(view -> showHome());
        navCatalog.setOnClickListener(view -> startFeature("catalog"));
        navStores.setOnClickListener(view -> startFeature("stores"));
        navB2B.setOnClickListener(view -> startFeature("b2b"));
        navAccount.setOnClickListener(view -> startFeature("account"));

        refreshButton.setOnClickListener(view -> loadCatalog());
        filterAll.setOnClickListener(view -> setFilter("all"));
        filterPromotions.setOnClickListener(view -> setFilter("promotions"));
        filterLowest.setOnClickListener(view -> setFilter("lowest"));
        searchInput.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                applyFilters();
                showSearchSuggestions(s.toString());
            }
            @Override public void afterTextChanged(Editable s) {}
        });
    }

    /* ---------- Recherche live avec suggestions (parité web) ---------- */

    private void showSearchSuggestions(String query) {
        String trimmed = query.trim().toLowerCase(Locale.FRANCE);
        suggestionsContainer.removeAllViews();

        if (trimmed.isEmpty() || currentSummary == null) {
            suggestionsContainer.setVisibility(View.GONE);
            return;
        }

        int shown = 0;
        for (CatalogSnapshotParser.ProductItem product : currentSummary.getProducts()) {
            String name = product.getName().toLowerCase(Locale.FRANCE);
            String brand = product.getBrand().toLowerCase(Locale.FRANCE);
            String store = product.getStoreName().toLowerCase(Locale.FRANCE);
            if (!name.contains(trimmed) && !brand.contains(trimmed) && !store.contains(trimmed)) {
                continue;
            }
            shown++;
            if (shown > 6) break;

            TextView suggestion = new TextView(this);
            suggestion.setText(product.getName() + " — " + product.getStoreName());
            suggestion.setTextSize(14);
            suggestion.setTextColor(ContextCompat.getColor(this, R.color.textPrimary));
            suggestion.setPadding(dp(12), dp(10), dp(12), dp(10));
            suggestion.setBackgroundResource(R.drawable.search_chip);
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
            );
            params.setMargins(0, 0, 0, dp(4));
            suggestion.setLayoutParams(params);
            suggestion.setOnClickListener(view -> {
                suggestionsContainer.setVisibility(View.GONE);
                searchInput.setText("");
                showProductDetail(product);
            });
            suggestionsContainer.addView(suggestion);
        }

        if (shown == 0) {
            suggestionsContainer.setVisibility(View.GONE);
        } else {
            suggestionsContainer.setVisibility(View.VISIBLE);
        }
    }

    private void loadCatalog() {
        if (refreshButton != null) refreshButton.setEnabled(false);
        if (statusText != null) statusText.setText(R.string.loading_catalog);

        apiClient.getPublicSnapshot(new ApiClient.Callback<String>() {
            @Override
            public void onSuccess(String response) {
                try {
                    CatalogSnapshotParser.CatalogSummary summary =
                        CatalogSnapshotParser.parse(response);
                    runOnUiThread(() -> renderCatalog(summary));
                } catch (Exception error) {
                    showError(error);
                }
            }

            @Override
            public void onError(String message) {
                showError(new Exception(message));
            }
        });
    }

    private void renderCatalog(CatalogSnapshotParser.CatalogSummary summary) {
        currentSummary = summary;
        if (showingDetail) return;
        refreshButton.setEnabled(true);
        statusText.setText(getString(
            R.string.catalog_synced,
            summary.getStores().size(),
            summary.getProducts().size()
        ));
        storesContainer.removeAllViews();
        renderStores(summary.getStores());
        applyFilters();
        if (pendingProductId != null) {
            showProductById(pendingProductId);
            pendingProductId = null;
        }
    }

    private void renderStores(List<CatalogSnapshotParser.StoreItem> stores) {
        for (CatalogSnapshotParser.StoreItem store : stores) {
            storesContainer.addView(createStoreCard(store));
        }
    }

    private void applyFilters() {
        if (currentSummary == null || showingDetail) return;
        String query = searchInput.getText().toString().trim().toLowerCase(Locale.FRANCE);
        ArrayList<CatalogSnapshotParser.ProductItem> filtered = new ArrayList<>();

        for (CatalogSnapshotParser.ProductItem product : currentSummary.getProducts()) {
            String searchable = (
                product.getName() + " " +
                    product.getStoreName() + " " +
                    product.getBrand() + " " +
                    product.getCategory()
            ).toLowerCase(Locale.FRANCE);
            if (!query.isEmpty() && !searchable.contains(query)) continue;
            if ("promotions".equals(filterMode) && !product.isPromo()) continue;
            filtered.add(product);
        }

        if ("lowest".equals(filterMode)) {
            Collections.sort(filtered, (left, right) ->
                Double.compare(left.getPrice(), right.getPrice()));
        }

        renderProducts(filtered);
    }

    private void setFilter(String mode) {
        filterMode = mode;
        setFilterStyle(filterAll, "all".equals(mode));
        setFilterStyle(filterPromotions, "promotions".equals(mode));
        setFilterStyle(filterLowest, "lowest".equals(mode));
        applyFilters();
    }

    private void setFilterStyle(TextView filter, boolean selected) {
        filter.setBackgroundResource(selected
            ? R.drawable.filter_selected
            : R.drawable.filter_unselected);
        filter.setTextColor(ContextCompat.getColor(
            this,
            selected ? R.color.white : R.color.textSecondary
        ));
        filter.setTypeface(filter.getTypeface(), selected
            ? android.graphics.Typeface.BOLD
            : android.graphics.Typeface.NORMAL);
    }

    private void renderProducts(List<CatalogSnapshotParser.ProductItem> products) {
        productsContainer.removeAllViews();
        productCount.setText(getString(R.string.product_count, products.size()));

        for (int i = 0; i < products.size(); i += 2) {
            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ));

            row.addView(createProductCard(products.get(i)));
            if (i + 1 < products.size()) {
                row.addView(createProductCard(products.get(i + 1)));
            } else {
                View spacer = new View(this);
                LinearLayout.LayoutParams spacerParams = new LinearLayout.LayoutParams(
                    0,
                    1,
                    1
                );
                spacerParams.setMargins(dp(6), 0, 0, 0);
                spacer.setLayoutParams(spacerParams);
                row.addView(spacer);
            }
            productsContainer.addView(row);
        }
    }

    private View createStoreCard(CatalogSnapshotParser.StoreItem store) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(12), dp(12), dp(12), dp(14));

        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.WHITE);
        background.setCornerRadius(dp(22));
        card.setBackground(background);

        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(
            dp(220),
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        cardParams.setMargins(0, 0, dp(12), 0);
        card.setLayoutParams(cardParams);

        ImageView image = new ImageView(this);
        image.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(115)
        ));
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        image.setBackgroundColor(Color.parseColor("#E9EDF3"));
        image.setClipToOutline(true);
        card.addView(image);
        imageLoader.load(image, store.getImage());

        TextView title = createText(store.getName(), 15, R.color.textPrimary, true);
        title.setMaxLines(1);
        title.setLayoutParams(createTextParams(9));
        card.addView(title);

        TextView detail = createText(store.getCity(), 12, R.color.textSecondary, false);
        detail.setLayoutParams(createTextParams(3));
        card.addView(detail);

        TextView specialty = createText(store.getSpecialty(), 11, R.color.textSecondary, false);
        specialty.setMaxLines(2);
        specialty.setLayoutParams(createTextParams(6));
        card.addView(specialty);
        return card;
    }

    private View createProductCard(CatalogSnapshotParser.ProductItem product) {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(10), dp(10), dp(10), dp(14));

        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.WHITE);
        background.setCornerRadius(dp(22));
        card.setBackground(background);

        LinearLayout.LayoutParams cardParams = new LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            1
        );
        cardParams.setMargins(dp(6), 0, dp(6), dp(14));
        card.setLayoutParams(cardParams);
        card.setOnClickListener(view -> showProductDetail(product));

        FrameLayout imageFrame = new FrameLayout(this);
        imageFrame.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(180)
        ));

        ImageView image = new ImageView(this);
        image.setLayoutParams(new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        image.setBackgroundColor(Color.parseColor("#E9EDF3"));
        image.setClipToOutline(true);
        imageFrame.addView(image);
        imageLoader.load(image, product.getImage());

        if (product.isPromo()) {
            TextView badge = new TextView(this);
            badge.setText(R.string.promo_badge);
            badge.setTextColor(Color.WHITE);
            badge.setTextSize(10);
            badge.setTypeface(badge.getTypeface(), android.graphics.Typeface.BOLD);
            badge.setPadding(dp(9), dp(6), dp(9), dp(6));
            GradientDrawable badgeBackground = new GradientDrawable();
            badgeBackground.setColor(Color.parseColor("#2563EB"));
            badgeBackground.setCornerRadius(dp(12));
            badge.setBackground(badgeBackground);
            FrameLayout.LayoutParams badgeParams = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT
            );
            badgeParams.gravity = Gravity.TOP | Gravity.START;
            badgeParams.setMargins(dp(8), dp(8), 0, 0);
            badge.setLayoutParams(badgeParams);
            imageFrame.addView(badge);
        }

        TextView heart = new TextView(this);
        heart.setText("♡");
        heart.setTextColor(Color.parseColor("#0A2540"));
        heart.setTextSize(18);
        heart.setGravity(Gravity.CENTER);
        heart.setPadding(dp(8), dp(5), dp(8), dp(5));
        GradientDrawable heartBackground = new GradientDrawable();
        heartBackground.setColor(Color.WHITE);
        heartBackground.setCornerRadius(dp(18));
        heart.setBackground(heartBackground);
        FrameLayout.LayoutParams heartParams = new FrameLayout.LayoutParams(
            dp(36),
            dp(36)
        );
        heartParams.gravity = Gravity.TOP | Gravity.END;
        heartParams.setMargins(0, dp(8), dp(8), 0);
        heart.setLayoutParams(heartParams);
        boolean favoriteSelected = parseFavorites().contains(product.getId());
        heart.setText(favoriteSelected ? "♥" : "♡");
        heart.setTextColor(ContextCompat.getColor(
            this,
            favoriteSelected ? R.color.blue : R.color.textPrimary
        ));
        heart.setOnClickListener(view -> toggleFavorite(product.getId(), heart));
        imageFrame.addView(heart);
        card.addView(imageFrame);

        TextView brand = createText(
            product.getBrand().isEmpty() ? product.getStoreName() : product.getBrand(),
            10,
            R.color.blue,
            true
        );
        brand.setAllCaps(true);
        brand.setLayoutParams(createTextParams(10));
        card.addView(brand);

        TextView title = createText(product.getName(), 14, R.color.textPrimary, true);
        title.setMaxLines(2);
        title.setLayoutParams(createTextParams(5));
        card.addView(title);

        TextView rating = createText(
            product.getRating() > 0
                ? String.format(Locale.FRANCE, "★ %.1f", product.getRating())
                : "Nouveau",
            11,
            R.color.textSecondary,
            false
        );
        rating.setLayoutParams(createTextParams(4));
        card.addView(rating);

        TextView price = createText(formatPrice(product.getPrice()), 16, R.color.blue, true);
        price.setLayoutParams(createTextParams(8));
        card.addView(price);

        if (product.isPromo()) {
            TextView original = createText(
                formatPrice(product.getOriginalPrice()),
                11,
                R.color.textSecondary,
                false
            );
            original.setPaintFlags(original.getPaintFlags() | Paint.STRIKE_THRU_TEXT_FLAG);
            original.setLayoutParams(createTextParams(2));
            card.addView(original);
        }
        return card;
    }

    private void showProductDetail(CatalogSnapshotParser.ProductItem product) {
        showingDetail = true;
        setContentView(R.layout.activity_product_detail);

        ImageView image = findViewById(R.id.detail_image);
        TextView brand = findViewById(R.id.detail_brand);
        TextView title = findViewById(R.id.detail_title);
        TextView store = findViewById(R.id.detail_store);
        TextView price = findViewById(R.id.detail_price);
        TextView original = findViewById(R.id.detail_original);
        TextView rating = findViewById(R.id.detail_rating);
        TextView description = findViewById(R.id.detail_description);
        TextView category = findViewById(R.id.detail_category);
        TextView back = findViewById(R.id.detail_back);
        TextView favorite = findViewById(R.id.detail_favorite);
        Button add = findViewById(R.id.detail_add);
        Button buy = findViewById(R.id.detail_buy);
        Button compare = findViewById(R.id.detail_compare);
        Button review = findViewById(R.id.detail_review);

        imageLoader.load(image, product.getImage());
        brand.setText(product.getBrand().isEmpty() ? product.getStoreName() : product.getBrand());
        title.setText(product.getName());
        store.setText(product.getStoreName());
        price.setText(formatPrice(product.getPrice()));
        description.setText(product.getDescription().isEmpty()
            ? product.getName()
            : product.getDescription());
        category.setText(product.getCategory());
        rating.setText(getString(
            R.string.rating_format,
            product.getRating(),
            product.getReviewCount()
        ));

        if (product.isPromo()) {
            original.setText(formatPrice(product.getOriginalPrice()));
            original.setPaintFlags(original.getPaintFlags() | Paint.STRIKE_THRU_TEXT_FLAG);
        } else {
            original.setVisibility(View.GONE);
        }

        back.setOnClickListener(view -> showHome());
        boolean detailFavoriteSelected = parseFavorites().contains(product.getId());
        favorite.setText(detailFavoriteSelected ? "♥" : "♡");
        favorite.setTextColor(ContextCompat.getColor(
            this,
            detailFavoriteSelected ? R.color.blue : R.color.textPrimary
        ));
        favorite.setOnClickListener(view -> {
            toggleFavorite(product.getId(), favorite);
        });
        CatalogSnapshotParser.VariantItem variant = findVariant(product.getId());
        add.setOnClickListener(view -> {
            if (variant != null) {
                cartManager.add(product.getId(), variant.getId(), 1);
                Toast.makeText(this, R.string.added_to_cart, Toast.LENGTH_SHORT).show();
            }
        });
        buy.setOnClickListener(view -> {
            if (variant != null) {
                cartManager.add(product.getId(), variant.getId(), 1);
                startFeature("cart");
            }
        });
        compare.setOnClickListener(view -> startFeature("compare"));
        review.setOnClickListener(view -> {
            Intent intent = new Intent(this, FeatureActivity.class);
            intent.putExtra("mode", "reviews");
            intent.putExtra("productId", product.getId());
            startActivity(intent);
        });
    }

    private CatalogSnapshotParser.VariantItem findVariant(String productId) {
        if (currentSummary == null) return null;
        for (CatalogSnapshotParser.VariantItem variant : currentSummary.getVariants()) {
            if (variant.getProductId().equals(productId)) return variant;
        }
        return null;
    }

    private void showProductById(String productId) {
        if (currentSummary == null) return;
        for (CatalogSnapshotParser.ProductItem product : currentSummary.getProducts()) {
            if (product.getId().equals(productId)) {
                showProductDetail(product);
                return;
            }
        }
    }

    private void toggleFavorite(String productId, TextView heart) {
        List<String> favorites = parseFavorites();
        boolean selected = favorites.contains(productId);
        if (selected) {
            favorites.remove(productId);
        } else {
            favorites.add(productId);
        }
        JSONArray array = new JSONArray();
        for (String id : favorites) array.put(id);
        sessionStore.setFavorites(array.toString());
        heart.setText(selected ? "♡" : "♥");
        heart.setTextColor(ContextCompat.getColor(
            this,
            selected ? R.color.textPrimary : R.color.blue
        ));
        if (!sessionStore.getToken().isEmpty()) {
            apiClient.request("POST",
                "/api/v1/client/favorites/products/" + productId,
                null,
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {}
                    @Override public void onError(String message) {
                        runOnUiThread(() -> Toast.makeText(
                            MainActivity.this,
                            message,
                            Toast.LENGTH_SHORT
                        ).show());
                    }
                });
        }
    }

    private List<String> parseFavorites() {
        List<String> result = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(sessionStore.getFavorites());
            for (int i = 0; i < array.length(); i++) result.add(array.optString(i));
        } catch (JSONException ignored) {
        }
        return result;
    }

    private void startFeature(String mode) {
        Intent intent = new Intent(this, FeatureActivity.class);
        intent.putExtra("mode", mode);
        startActivity(intent);
    }

    private TextView createText(
        String text,
        float size,
        int colorResource,
        boolean bold
    ) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextSize(size);
        view.setTextColor(ContextCompat.getColor(this, colorResource));
        view.setTypeface(view.getTypeface(), bold
            ? android.graphics.Typeface.BOLD
            : android.graphics.Typeface.NORMAL);
        return view;
    }

    private LinearLayout.LayoutParams createTextParams(int topMargin) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        params.setMargins(0, dp(topMargin), 0, 0);
        return params;
    }

    private String formatPrice(double price) {
        NumberFormat currency = NumberFormat.getInstance(Locale.FRANCE);
        return currency.format(Math.round(price)) + " Ar";
    }

    private void showError(Exception error) {
        runOnUiThread(() -> {
            if (showingDetail) showHome();
            if (refreshButton != null) refreshButton.setEnabled(true);
            if (statusText != null) {
                statusText.setText(getString(R.string.catalog_error, error.getMessage()));
            }
            if (storesContainer != null) storesContainer.removeAllViews();
            if (productsContainer != null) productsContainer.removeAllViews();
            if (productCount != null) productCount.setText("");
        });
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void applyTheme(boolean dark) {
        int mode = dark
            ? AppCompatDelegate.MODE_NIGHT_YES
            : AppCompatDelegate.MODE_NIGHT_NO;
        AppCompatDelegate.setDefaultNightMode(mode);
    }

    private void updateConnectivity() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        boolean online = false;
        if (cm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
                online = nc != null && (nc.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                    || nc.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                    || nc.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET));
            } else {
                android.net.NetworkInfo ni = cm.getActiveNetworkInfo();
                online = ni != null && ni.isConnected();
            }
        }
        connectivityIndicator.setBackgroundResource(online
            ? R.drawable.connectivity_online
            : R.drawable.connectivity_offline);
        connectivityText.setText(online
            ? getString(R.string.connectivity_online)
            : getString(R.string.connectivity_offline));
    }

    @Override
    public void onBackPressed() {
        if (showingDetail) {
            showHome();
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        apiClient.close();
        imageLoader.close();
        super.onDestroy();
    }
}
