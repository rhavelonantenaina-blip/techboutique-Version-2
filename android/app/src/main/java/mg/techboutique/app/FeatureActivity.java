package mg.techboutique.app;

import android.content.Intent;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

public class FeatureActivity extends AppCompatActivity {
    private final ApiClient apiClient = new ApiClient();
    private final ImageLoader imageLoader = new ImageLoader();
    private SessionStore sessionStore;
    private CartManager cartManager;
    private LinearLayout content;
    private String mode;
    private CatalogSnapshotParser.CatalogSummary summary;
    private final List<String> compareIds = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        sessionStore = new SessionStore(this);
        cartManager = new CartManager(sessionStore);
        apiClient.setBearerToken(sessionStore.getToken());
        boolean darkMode = sessionStore.getDarkMode();
        int nightMode = darkMode
            ? androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES
            : androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_NO;
        androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(nightMode);
        mode = getIntent().getStringExtra("mode");
        if (mode == null) mode = "catalog";
        setScreen(getTitleForMode(mode));
        routeMode(mode);
    }

    private void setScreen(String title) {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(ContextCompat.getColor(this, R.color.pageBackground));

        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(18), dp(14), dp(18), dp(14));
        header.setBackgroundColor(ContextCompat.getColor(this, R.color.white));

        TextView back = text("‹", 28, R.color.textPrimary, true);
        back.setGravity(Gravity.CENTER);
        back.setLayoutParams(new LinearLayout.LayoutParams(dp(42), dp(42)));
        back.setOnClickListener(view -> finish());
        header.addView(back);

        TextView titleView = text(title, 20, R.color.textPrimary, true);
        titleView.setLayoutParams(new LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            1
        ));
        titleView.setGravity(Gravity.CENTER);
        header.addView(titleView);

        View spacer = new View(this);
        spacer.setLayoutParams(new LinearLayout.LayoutParams(dp(42), dp(42)));
        header.addView(spacer);
        root.addView(header);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            0,
            1
        ));

        content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(18), dp(18), dp(18), dp(28));
        scroll.addView(content);
        root.addView(scroll);
        setContentView(root);
    }

    private void routeMode(String selectedMode) {
        switch (selectedMode) {
            case "catalog":
                showCatalog(false);
                break;
            case "promotions":
                showCatalog(true);
                break;
            case "stores":
                showStores();
                break;
            case "favorites":
                showFavorites();
                break;
            case "cart":
                showCart();
                break;
            case "account":
                showAccount();
                break;
            case "orders":
                showOrders();
                break;
            case "library":
                showLibrary();
                break;
            case "b2b":
                showB2B();
                break;
            case "tracking":
                showTracking();
                break;
            case "security":
                showSecurity();
                break;
            case "compare":
                showCompare();
                break;
            case "help":
                showHelp();
                break;
            case "location":
                showLocation();
                break;
            case "profile":
                showProfile();
                break;
            case "addresses":
                showAddresses();
                break;
            case "after_sales":
                showAfterSales();
                break;
            case "reviews":
                showReviews(getIntent().getStringExtra("productId"));
                break;
            case "notifications":
                showNotifications();
                break;
            case "categories":
                showCategories();
                break;
            case "settings":
                showSettings();
                break;
            default:
                showCatalog(false);
        }
    }

    private String getTitleForMode(String selectedMode) {
        switch (selectedMode) {
            case "stores": return "Boutiques";
            case "favorites": return "Favoris";
            case "cart": return "Mon panier";
            case "account": return "Mon compte";
            case "orders": return "Mes commandes";
            case "library": return "Bibliothèque";
            case "b2b": return "B2B & devis";
            case "tracking": return "Suivi livraison";
            case "security": return "Sécurité";
            case "compare": return "Comparer";
            case "help": return "Assistance";
            case "location": return "Ma ville";
            case "profile": return "Profil";
            case "addresses": return "Adresses";
            case "after_sales": return "SAV & retours";
            case "reviews": return "Avis produit";
            case "promotions": return "Promotions";
            case "categories": return "Catégories";
            case "settings": return "Paramètres";
            default: return "Catalogue";
        }
    }

    private void showCatalog(boolean promotionsOnly) {
        loading("Chargement du catalogue…");
        getSnapshot(snapshot -> {
            summary = snapshot;
            content.removeAllViews();
            addTitle(promotionsOnly ? "Promotions en cours" : "Tout le catalogue");
            List<CatalogSnapshotParser.ProductItem> products = snapshot.getProducts();
            for (CatalogSnapshotParser.ProductItem product : products) {
                if (promotionsOnly && !product.isPromo()) continue;
                content.addView(createCatalogCard(product));
            }
        });
    }

    private void showStores() {
        loading("Chargement des boutiques…");
        getSnapshot(snapshot -> {
            summary = snapshot;
            content.removeAllViews();
            addTitle("Toutes les boutiques");
            for (CatalogSnapshotParser.StoreItem store : snapshot.getStores()) {
                LinearLayout card = card();
                card.setOnClickListener(view -> showStoreDetail(store));
                ImageView image = imageView(dp(150));
                imageLoader.load(image, store.getImage());
                card.addView(image);
                card.addView(text(store.getName(), 17, R.color.textPrimary, true));
                card.addView(text(store.getCity(), 13, R.color.textSecondary, false));
                card.addView(text(store.getSpecialty(), 12, R.color.textSecondary, false));
                card.addView(text(store.getPhone(), 13, R.color.blue, true));
                content.addView(card);
            }
        });
    }

    private void showStoreDetail(CatalogSnapshotParser.StoreItem store) {
        content.removeAllViews();
        addTitle(store.getName());
        content.addView(text(store.getCity() + " · " + store.getSpecialty(), 14, R.color.textSecondary, false));
        content.addView(text(store.getPhone(), 14, R.color.blue, true));
        for (CatalogSnapshotParser.ProductItem product : summary.getProducts()) {
            if (product.getStoreName().equals(store.getName())) {
                content.addView(createCatalogCard(product));
            }
        }
    }

    private void showFavorites() {
        loading("Chargement des favoris…");
        getSnapshot(snapshot -> {
            summary = snapshot;
            content.removeAllViews();
            addTitle("Mes produits favoris");
            List<String> ids = parseStringArray(sessionStore.getFavorites());
            boolean found = false;
            for (CatalogSnapshotParser.ProductItem product : snapshot.getProducts()) {
                if (ids.contains(product.getId())) {
                    found = true;
                    content.addView(createCatalogCard(product));
                }
            }
            if (!found) {
                content.addView(text("Aucun favori pour le moment.", 14, R.color.textSecondary, false));
            }
        });
    }

    private void showCart() {
        loading("Chargement du panier…");
        getSnapshot(snapshot -> {
            summary = snapshot;
            content.removeAllViews();
            addTitle("Panier");
            List<CartManager.CartItem> cartItems = cartManager.getItems();
            if (cartItems.isEmpty()) {
                content.addView(text("Votre panier est vide.", 15, R.color.textSecondary, false));
                return;
            }
            double subtotal = 0;
            for (CartManager.CartItem item : cartItems) {
                CatalogSnapshotParser.ProductItem product = findProduct(item.productId);
                CatalogSnapshotParser.VariantItem variant = findVariant(item.variantId);
                if (product == null || variant == null) continue;
                double price = variant.getEffectivePrice();
                subtotal += price * item.quantity;
                LinearLayout card = card();
                card.addView(text(product.getName(), 16, R.color.textPrimary, true));
                card.addView(text(variant.getName(), 12, R.color.textSecondary, false));
                card.addView(text(formatPrice(price * item.quantity), 15, R.color.blue, true));

                LinearLayout quantity = new LinearLayout(this);
                quantity.setOrientation(LinearLayout.HORIZONTAL);
                quantity.setGravity(Gravity.CENTER_VERTICAL);
                Button minus = button("−", false);
                Button plus = button("+", false);
                TextView count = text(String.valueOf(item.quantity), 15, R.color.textPrimary, true);
                minus.setOnClickListener(view -> {
                    cartManager.setQuantity(item.productId, item.variantId, item.quantity - 1);
                    showCart();
                });
                plus.setOnClickListener(view -> {
                    cartManager.setQuantity(item.productId, item.variantId, item.quantity + 1);
                    showCart();
                });
                quantity.addView(minus);
                quantity.addView(count);
                quantity.addView(plus);
                card.addView(quantity);
                Button remove = button("Retirer", false);
                remove.setOnClickListener(view -> {
                    cartManager.remove(item.productId, item.variantId);
                    showCart();
                });
                card.addView(remove);
                content.addView(card);
            }

            // ---------- Résumé avec code promo (parité web) ----------
            final double cartSubtotal = subtotal;
            LinearLayout resume = card();
            resume.addView(text("Sous-total : " + formatPrice(cartSubtotal), 15, R.color.textSecondary, false));
            if (!cartManager.getPromoCode().isEmpty()) {
                LinearLayout promoLine = new LinearLayout(this);
                promoLine.setOrientation(LinearLayout.HORIZONTAL);
                promoLine.setGravity(Gravity.CENTER_VERTICAL);
                promoLine.addView(text("Remise (" + cartManager.getPromoCode() + ") : −" + formatPrice(cartManager.getPromoDiscount()), 14, R.color.blue, true));
                Button retirer = button("Retirer le code", false);
                retirer.setOnClickListener(view -> {
                    cartManager.clearPromoCode();
                    showCart();
                });
                promoLine.addView(retirer);
                resume.addView(promoLine);
            } else {
                EditText promoInput = input("Code promo (ex: BIENVENUE10)", "");
                Button appliquer = button("Appliquer", false);
                appliquer.setOnClickListener(view -> {
                    String code = promoInput.getText().toString();
                    if (cartManager.setPromoCode(code, cartSubtotal)) {
                        Toast.makeText(this, "Code promo appliqué : " + cartManager.getPromoLabel(), Toast.LENGTH_SHORT).show();
                        showCart();
                    } else {
                        Toast.makeText(this, "Code promo invalide ou montant minimum non atteint.", Toast.LENGTH_LONG).show();
                    }
                });
                resume.addView(promoInput);
                resume.addView(appliquer);
            }
            double total = cartManager.getTotal();
            resume.addView(text("Total : " + formatPrice(total), 20, R.color.blue, true));
            content.addView(resume);

            Button checkout = button("Commander", true);
            checkout.setOnClickListener(view -> showCheckout());
            content.addView(checkout);
        });
    }

    private void showCheckout() {
        if (sessionStore.getToken().isEmpty()) {
            showAuth(false, "cart");
            return;
        }
        content.removeAllViews();
        addTitle("Livraison & paiement");

        // Récapitulatif avec code promo (parité web)
        double subtotal = cartManager.getSubtotal();
        double total = cartManager.getTotal();
        LinearLayout resume = card();
        resume.addView(text("Sous-total : " + formatPrice(subtotal), 15, R.color.textSecondary, false));
        if (!cartManager.getPromoCode().isEmpty()) {
            resume.addView(text("Remise (" + cartManager.getPromoCode() + ") : −" + formatPrice(cartManager.getPromoDiscount()), 14, R.color.blue, true));
        }
        resume.addView(text("Total à payer : " + formatPrice(total), 18, R.color.blue, true));
        content.addView(resume);

        JSONObject account = sessionStore.getAccount();
        EditText name = input("Nom complet", account == null ? "" : account.optString("name"));
        EditText phone = input("Téléphone", account == null ? "" : account.optString("phone"));
        EditText email = input("E-mail", account == null ? "" : account.optString("email"));
        EditText address = input("Adresse de livraison", "");
        content.addView(name);
        content.addView(phone);
        content.addView(email);
        content.addView(address);
        Button cod = button("Paiement à la livraison", true);
        cod.setOnClickListener(view -> createOrder(
            name.getText().toString(),
            phone.getText().toString(),
            email.getText().toString(),
            address.getText().toString(),
            "cash",
            cartManager.getPromoCode()
        ));
        content.addView(cod);
        Button mobile = button("Payer avec Mobile Money", false);
        mobile.setOnClickListener(view -> createOrder(
            name.getText().toString(),
            phone.getText().toString(),
            email.getText().toString(),
            address.getText().toString(),
            "mobile_money",
            cartManager.getPromoCode()
        ));
        content.addView(mobile);
    }

    private void createOrder(
        String name,
        String phone,
        String email,
        String address,
        String paymentMethod,
        String promoCode
    ) {
        if (name.trim().isEmpty() || phone.trim().isEmpty() || address.trim().isEmpty()) {
            Toast.makeText(this, "Nom, téléphone et adresse requis.", Toast.LENGTH_LONG).show();
            return;
        }
        JSONArray items = new JSONArray();
        try {
            for (CartManager.CartItem item : cartManager.getItems()) {
                JSONObject json = new JSONObject();
                json.put("variantId", item.variantId);
                json.put("quantity", item.quantity);
                items.put(json);
            }
        } catch (JSONException error) {
            Toast.makeText(this, "Panier invalide.", Toast.LENGTH_SHORT).show();
            return;
        }
        JSONObject body = new JSONObject();
        try {
            body.put("idempotencyKey", "android-" + UUID.randomUUID());
            body.put("customerName", name);
            body.put("customerPhone", phone);
            body.put("customerEmail", email);
            body.put("deliveryMethod", "delivery");
            body.put("deliveryAddress", address);
            body.put("items", items);
            body.put("cashOnDelivery", "cash".equals(paymentMethod));
            if (promoCode != null && !promoCode.isEmpty()) {
                body.put("promoCode", promoCode);
            }
        } catch (JSONException error) {
            return;
        }
        loading("Création de la commande…");
        apiClient.request("POST", "/api/v1/public/orders", body.toString(),
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONObject order = new JSONObject(response).optJSONObject("order");
                        if (order == null) throw new JSONException("order");
                        runOnUiThread(() -> {
                            if ("cash".equals(paymentMethod)) {
                                confirmPayment(order);
                            } else {
                                showMobileMoney(order);
                            }
                        });
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Réponse commande invalide."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void confirmPayment(JSONObject order) {
        JSONObject body = new JSONObject();
        try {
            body.put("orderId", order.optString("id"));
            body.put("idempotencyKey", "android-pay-" + UUID.randomUUID());
            body.put("method", "cash");
            body.put("amount", order.optDouble("totalAmount", 0));
            body.put("reference", "ANDROID-" + order.optString("orderNumber"));
        } catch (JSONException error) {
            return;
        }
        loading("Confirmation du paiement…");
        apiClient.request("POST", "/api/v1/public/payments", body.toString(),
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    runOnUiThread(() -> {
                        showPaymentSuccess(order);
                    });
                }

                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void showMobileMoney(JSONObject order) {
        content.removeAllViews();
        addTitle("Paiement Mobile Money");
        content.addView(text(
            "Montant : " + formatPrice(order.optDouble("totalAmount", 0)),
            18,
            R.color.blue,
            true
        ));
        EditText operator = input("Opérateur (MVOLA, ORANGE_MONEY, AIRTEL_MONEY)", "MVOLA");
        EditText beneficiary = input("Numéro du bénéficiaire", "");
        EditText payer = input("Nom de l’envoyeur", "");
        EditText simName = input("Nom inscrit sur la puce", "");
        EditText reference = input("Référence SMS opérateur", "");
        content.addView(operator);
        content.addView(beneficiary);
        content.addView(payer);
        content.addView(simName);
        content.addView(reference);
        Button submit = button("Soumettre le paiement", true);
        submit.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("orderId", order.optString("id"));
                body.put("idempotencyKey", "android-mm-" + UUID.randomUUID());
                body.put("operator", operator.getText().toString().toUpperCase(Locale.FRANCE));
                body.put("paymentMode", "full");
                body.put("beneficiaryPhone", beneficiary.getText().toString());
                body.put("payerName", payer.getText().toString());
                body.put("simRegisteredName", simName.getText().toString());
                body.put("reference", reference.getText().toString());
            } catch (JSONException ignored) {
                return;
            }
            loading("Soumission du paiement…");
            apiClient.request("POST", "/api/v1/public/payments/mobile-money",
                body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> showPaymentSuccess(order));
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(submit);
    }

    private void showPaymentSuccess(JSONObject order) {
        cartManager.clear();
        content.removeAllViews();
        addTitle("Commande confirmée");
        content.addView(text(
            "Commande " + order.optString("orderNumber") + " créée.",
            18,
            R.color.textPrimary,
            true
        ));
        content.addView(text(
            "Vous pouvez suivre votre commande depuis Mes commandes.",
            14,
            R.color.textSecondary,
            false
        ));
        Button orders = button("Voir mes commandes", true);
        orders.setOnClickListener(view -> startMode("orders"));
        content.addView(orders);
    }

    private void showB2BQuotes() {
        loading("Chargement des devis…");
        apiClient.request("GET", "/api/v1/client/b2b/quotes", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONArray rfqs = new JSONObject(response).optJSONArray("rfqs");
                        runOnUiThread(() -> renderB2BQuotes(rfqs));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Devis invalides."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderB2BQuotes(JSONArray rfqs) {
        content.removeAllViews();
        addTitle("Mes demandes B2B");
        if (rfqs == null || rfqs.length() == 0) {
            content.addView(text("Aucune demande B2B.", 14, R.color.textSecondary, false));
            return;
        }
        JSONObject account = sessionStore.getAccount();
        for (int i = 0; i < rfqs.length(); i++) {
            JSONObject rfq = rfqs.optJSONObject(i);
            if (rfq == null) continue;
            LinearLayout card = card();
            card.addView(text(
                rfq.optString("rfqNumber") + " · " + rfq.optString("status"),
                16,
                R.color.textPrimary,
                true
            ));
            card.addView(text(rfq.optString("companyOrName"), 13, R.color.textSecondary, false));
            JSONArray offers = rfq.optJSONArray("offers");
            if (offers != null) {
                for (int j = 0; j < offers.length(); j++) {
                    JSONObject offer = offers.optJSONObject(j);
                    if (offer == null) continue;
                    Button accept = button(
                        "Accepter " + formatPrice(offer.optDouble("total", 0)),
                        false
                    );
                    accept.setOnClickListener(view -> {
                        JSONObject body = new JSONObject();
                        try {
                            body.put("idempotencyKey", "android-b2b-" + UUID.randomUUID());
                            body.put("customerName", rfq.optString("companyOrName"));
                            body.put("customerPhone", rfq.optString("contact"));
                            body.put("customerEmail", account == null
                                ? ""
                                : account.optString("email"));
                        } catch (JSONException ignored) {
                            return;
                        }
                        apiClient.request("POST",
                            "/api/v1/public/b2b/quotes/" + rfq.optString("id") +
                                "/accept/" + offer.optString("id"),
                            body.toString(),
                            new ApiClient.Callback<String>() {
                                @Override public void onSuccess(String response) {
                                    runOnUiThread(() -> {
                                        Toast.makeText(
                                            FeatureActivity.this,
                                            "Devis accepté.",
                                            Toast.LENGTH_SHORT
                                        ).show();
                                        showB2BQuotes();
                                    });
                                }
                                @Override public void onError(String message) {
                                    runOnUiThread(() -> error(message));
                                }
                            });
                    });
                    card.addView(accept);
                }
            }
            Button cancel = button("Annuler la demande", false);
            cancel.setOnClickListener(view -> {
                apiClient.request("POST",
                    "/api/v1/public/b2b/quotes/" + rfq.optString("id") + "/cancel",
                    "{}",
                    new ApiClient.Callback<String>() {
                        @Override public void onSuccess(String response) {
                            runOnUiThread(() -> showB2BQuotes());
                        }
                        @Override public void onError(String message) {
                            runOnUiThread(() -> error(message));
                        }
                    });
            });
            card.addView(cancel);
            content.addView(card);
        }
    }

    private void showAccount() {
        if (sessionStore.getToken().isEmpty()) {
            showAuth(false, "account");
            return;
        }
        loading("Chargement du compte…");
        apiClient.request("GET", "/api/v1/client/auth/me", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONObject root = new JSONObject(response);
                        JSONObject account = root.optJSONObject("account");
                        if (account == null) {
                            sessionStore.clearAuth();
                            runOnUiThread(() -> showAuth(false, "account"));
                            return;
                        }
                        sessionStore.setAccount(account);
                        sessionStore.setCustomer(root.optJSONObject("customer"));
                        runOnUiThread(() -> renderAccount(account));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Compte invalide."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderAccount(JSONObject account) {
        content.removeAllViews();
        addTitle("Bonjour " + account.optString("name"));
        content.addView(text(account.optString("email"), 14, R.color.textSecondary, false));
        content.addView(text(account.optString("phone"), 14, R.color.textSecondary, false));
        addAccountButton("Mes commandes", "orders");
        addAccountButton("Bibliothèque", "library");
        addAccountButton("Favoris", "favorites");
        addAccountButton("Devis B2B", "b2b");
        addAccountButton("Suivi livraison", "tracking");
        addAccountButton("Catégories", "categories");
        addAccountButton("Modifier le profil", "profile");
        addAccountButton("Mes adresses", "addresses");
        addAccountButton("Sécurité & sessions", "security");
        addAccountButton("SAV & retours", "after_sales");
        addAccountButton("Paramètres", "settings");
        Button logout = button("Déconnexion", false);
        logout.setOnClickListener(view -> {
            sessionStore.clearAuth();
            apiClient.setBearerToken("");
            showAuth(false, "account");
        });
        content.addView(logout);
    }

    private void addAccountButton(String label, String target) {
        Button button = button(label, false);
        button.setOnClickListener(view -> startMode(target));
        content.addView(button);
    }

    private void showAuth(boolean register, String returnMode) {
        content.removeAllViews();
        addTitle(register ? "Créer un compte" : "Connexion");
        if ("cart".equals(returnMode)) {
            LinearLayout banner = new LinearLayout(this);
            banner.setOrientation(LinearLayout.HORIZONTAL);
            banner.setGravity(Gravity.CENTER_VERTICAL);
            banner.setPadding(dp(14), dp(12), dp(14), dp(12));
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(ContextCompat.getColor(this, R.color.softBlue));
            bg.setCornerRadius(dp(12));
            banner.setBackground(bg);
            TextView icon = text("🔒", 18, R.color.blue, true);
            icon.setPadding(0, 0, dp(10), 0);
            banner.addView(icon);
            TextView msg = text("Un compte est requis pour passer commande et suivre votre livraison. Votre panier est conservé.", 13, R.color.textPrimary, false);
            banner.addView(msg);
            content.addView(banner);

            LinearLayout benefits = new LinearLayout(this);
            benefits.setOrientation(LinearLayout.VERTICAL);
            benefits.setPadding(dp(14), dp(10), dp(14), dp(10));
            for (String benefit : new String[]{"Suivi de commande en temps réel", "Historique & factures", "Points de fidélité"}) {
                TextView b = text("✓  " + benefit, 12, R.color.textSecondary, false);
                benefits.addView(b);
            }
            content.addView(benefits);
        }
        EditText name = input("Nom", "");
        EditText identifier = input("E-mail ou téléphone", "");
        EditText password = input("Mot de passe", "");
        password.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        if (register) content.addView(name);
        content.addView(identifier);
        content.addView(password);
        Button submit = button(register ? "Créer mon compte" : "Se connecter", true);
        submit.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                if (register) {
                    body.put("name", name.getText().toString());
                    body.put("email", identifier.getText().toString());
                    body.put("password", password.getText().toString());
                } else {
                    body.put("identifier", identifier.getText().toString());
                    body.put("password", password.getText().toString());
                }
            } catch (JSONException ignored) {
                return;
            }
            loading(register ? "Création…": "Connexion…");
            apiClient.request("POST",
                register ? "/api/v1/client/auth/register" : "/api/v1/client/auth/login",
                body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        try {
                            JSONObject root = new JSONObject(response);
                            String token = root.optString("token");
                            sessionStore.setToken(token);
                            apiClient.setBearerToken(token);
                            runOnUiThread(() -> {
                                if ("cart".equals(returnMode)) showCheckout();
                                else if ("reviews".equals(returnMode)) {
                                    showReviews(getIntent().getStringExtra("productId"));
                                }
                                else showAccount();
                            });
                        } catch (JSONException error) {
                            runOnUiThread(() -> error("Réponse connexion invalide."));
                        }
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(submit);
        Button toggle = button(register ? "J’ai déjà un compte" : "Créer un compte", false);
        toggle.setOnClickListener(view -> showAuth(!register, returnMode));
        content.addView(toggle);
    }

    private void showProfile() {
        JSONObject account = sessionStore.getAccount();
        content.removeAllViews();
        addTitle("Modifier mon profil");
        EditText name = input("Nom", account == null ? "" : account.optString("name"));
        EditText email = input("E-mail", account == null ? "" : account.optString("email"));
        EditText phone = input("Téléphone", account == null ? "" : account.optString("phone"));
        content.addView(name);
        content.addView(email);
        content.addView(phone);
        Button save = button("Enregistrer", true);
        save.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("name", name.getText().toString());
                body.put("email", email.getText().toString());
                body.put("phone", phone.getText().toString());
            } catch (JSONException ignored) {
                return;
            }
            apiClient.request("PUT", "/api/v1/client/profile", body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> {
                            Toast.makeText(FeatureActivity.this, "Profil mis à jour.", Toast.LENGTH_SHORT).show();
                            showAccount();
                        });
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(save);
    }

    private void showAddresses() {
        JSONObject customer = sessionStore.getCustomer();
        content.removeAllViews();
        addTitle("Mes adresses");
        if (customer != null) {
            JSONArray addresses = customer.optJSONArray("addresses");
            if (addresses != null) {
                for (int i = 0; i < addresses.length(); i++) {
                    JSONObject address = addresses.optJSONObject(i);
                    if (address != null) {
                        content.addView(text(
                            address.optString("label") + " — " +
                                address.optString("street") + ", " + address.optString("city"),
                            14,
                            R.color.textPrimary,
                            false
                        ));
                    }
                }
            }
        }
        EditText label = input("Libellé", "");
        EditText street = input("Rue", "");
        EditText city = input("Ville", "");
        content.addView(label);
        content.addView(street);
        content.addView(city);
        Button add = button("Ajouter l’adresse", true);
        add.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("label", label.getText().toString());
                body.put("street", street.getText().toString());
                body.put("city", city.getText().toString());
            } catch (JSONException ignored) {
                return;
            }
            apiClient.request("POST", "/api/v1/client/addresses", body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> {
                            Toast.makeText(FeatureActivity.this, "Adresse ajoutée.", Toast.LENGTH_SHORT).show();
                            showAccount();
                        });
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(add);
    }

    private void showOrders() {
        loading("Chargement des commandes…");
        apiClient.request("GET", "/api/v1/client/orders", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONArray orders = new JSONObject(response).optJSONArray("orders");
                        runOnUiThread(() -> renderOrders(orders));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Commandes invalides."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderOrders(JSONArray orders) {
        content.removeAllViews();
        addTitle("Mes commandes");
        if (orders == null || orders.length() == 0) {
            content.addView(text("Aucune commande.", 15, R.color.textSecondary, false));
            return;
        }
        for (int i = 0; i < orders.length(); i++) {
            JSONObject order = orders.optJSONObject(i);
            if (order == null) continue;
            LinearLayout card = card();
            card.addView(text(order.optString("orderNumber"), 17, R.color.textPrimary, true));
            card.addView(text("Statut : " + order.optString("status"), 13, R.color.textSecondary, false));
            card.addView(text(formatPrice(order.optDouble("totalAmount", 0)), 16, R.color.blue, true));
            Button tracking = button("Suivi", false);
            tracking.setOnClickListener(view -> showOrderTracking(order.optString("id")));
            card.addView(tracking);
            Button returned = button("Demander un retour", false);
            returned.setOnClickListener(view -> showReturn(order.optString("id")));
            card.addView(returned);
            content.addView(card);
        }
    }

    private void showOrderTracking(String orderId) {
        loading("Chargement du suivi…");
        apiClient.request("GET", "/api/v1/client/orders/" + orderId + "/tracking", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    runOnUiThread(() -> {
                        content.removeAllViews();
                        addTitle("Suivi livraison");
                        try {
                            JSONObject root = new JSONObject(response);
                            JSONObject tracking = root.optJSONObject("tracking");
                            content.addView(text(
                                tracking == null
                                    ? "Suivi non disponible."
                                    : tracking.optString("status"),
                                15,
                                R.color.textPrimary,
                                true
                            ));
                        } catch (JSONException error) {
                            error("Suivi invalide.");
                        }
                    });
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void showReturn(String orderId) {
        content.removeAllViews();
        addTitle("Demander un retour");
        EditText reason = input("Motif du retour", "");
        content.addView(reason);
        Button send = button("Envoyer", true);
        send.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("reason", reason.getText().toString());
            } catch (JSONException ignored) {
                return;
            }
            apiClient.request("POST", "/api/v1/client/orders/" + orderId + "/return",
                body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> {
                            Toast.makeText(FeatureActivity.this, "Retour demandé.", Toast.LENGTH_SHORT).show();
                            showOrders();
                        });
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(send);
        Button cases = button("Mes dossiers SAV", false);
        cases.setOnClickListener(view -> showAfterSalesCases());
        content.addView(cases);
    }

    private void showAfterSalesCases() {
        loading("Chargement du SAV…");
        apiClient.request("GET", "/api/v1/client/after-sales", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONArray cases = new JSONObject(response).optJSONArray("cases");
                        runOnUiThread(() -> renderAfterSalesCases(cases));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Dossiers SAV invalides."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderAfterSalesCases(JSONArray cases) {
        content.removeAllViews();
        addTitle("Mes dossiers SAV");
        if (cases == null || cases.length() == 0) {
            content.addView(text("Aucun dossier SAV.", 14, R.color.textSecondary, false));
            return;
        }
        for (int i = 0; i < cases.length(); i++) {
            JSONObject afterSales = cases.optJSONObject(i);
            if (afterSales == null) continue;
            LinearLayout card = card();
            card.addView(text(
                afterSales.optString("type") + " · " + afterSales.optString("status"),
                15,
                R.color.textPrimary,
                true
            ));
            card.addView(text(afterSales.optString("reason"), 13, R.color.textSecondary, false));
            content.addView(card);
        }
    }

    private void showLibrary() {
        loading("Chargement de la bibliothèque…");
        apiClient.request("GET", "/api/v1/client/library", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONArray entries = new JSONObject(response).optJSONArray("entries");
                        runOnUiThread(() -> renderLibrary(entries));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Bibliothèque invalide."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderLibrary(JSONArray entries) {
        content.removeAllViews();
        addTitle("Bibliothèque numérique");
        if (entries == null || entries.length() == 0) {
            content.addView(text("Aucun contenu numérique acheté.", 15, R.color.textSecondary, false));
            return;
        }
        for (int i = 0; i < entries.length(); i++) {
            JSONObject entry = entries.optJSONObject(i);
            if (entry == null) continue;
            LinearLayout card = card();
            card.addView(text(entry.optString("productName"), 17, R.color.textPrimary, true));
            JSONArray modules = entry.optJSONArray("modules");
            card.addView(text(
                modules == null ? "0 module" : modules.length() + " modules",
                13,
                R.color.textSecondary,
                false
            ));
            if (modules != null) {
                for (int j = 0; j < modules.length(); j++) {
                    JSONObject module = modules.optJSONObject(j);
                    if (module == null) continue;
                    String moduleId = module.optString("id");
                    Button complete = button("Terminer : " + module.optString("title"), false);
                    complete.setOnClickListener(view -> {
                        JSONObject body = new JSONObject();
                        try {
                            body.put("moduleId", moduleId);
                            body.put("completed", true);
                        } catch (JSONException ignored) {
                            return;
                        }
                        apiClient.request("POST",
                            "/api/v1/client/library/" + entry.optString("productId") + "/progress",
                            body.toString(),
                            new ApiClient.Callback<String>() {
                                @Override public void onSuccess(String response) {
                                    runOnUiThread(() -> Toast.makeText(
                                        FeatureActivity.this,
                                        "Progression enregistrée.",
                                        Toast.LENGTH_SHORT
                                    ).show());
                                }
                                @Override public void onError(String message) {
                                    runOnUiThread(() -> error(message));
                                }
                            });
                    });
                    card.addView(complete);
                    Button download = button("Télécharger", false);
                    download.setOnClickListener(view -> {
                        File dir = getExternalFilesDir(null);
                        if (dir == null) dir = getFilesDir();
                        File target = new File(dir, module.optString("downloadFileName"));
                        apiClient.downloadToFile(
                            "/api/v1/client/library/" +
                                entry.optString("productId") +
                                "/download/" + moduleId,
                            target,
                            new ApiClient.Callback<File>() {
                                @Override public void onSuccess(File file) {
                                    runOnUiThread(() -> Toast.makeText(
                                        FeatureActivity.this,
                                        "Téléchargé : " + file.getName(),
                                        Toast.LENGTH_SHORT
                                    ).show());
                                }
                                @Override public void onError(String message) {
                                    runOnUiThread(() -> error(message));
                                }
                            });
                    });
                    card.addView(download);
                }
            }
            content.addView(card);
        }
    }

    private void showB2B() {
        if (sessionStore.getToken().isEmpty()) {
            showAuth(false, "b2b");
            return;
        }
        content.removeAllViews();
        addTitle("Nouvelle demande B2B");
        EditText company = input("Entreprise / nom", "");
        EditText contact = input("Contact", "");
        EditText quantity = input("Quantité", "1");
        EditText specs = input("Besoin détaillé", "");
        EditText location = input("Lieu de livraison", "");
        content.addView(company);
        content.addView(contact);
        content.addView(quantity);
        content.addView(specs);
        content.addView(location);
        Button submit = button("Envoyer la demande", true);
        submit.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("companyOrName", company.getText().toString());
                body.put("contact", contact.getText().toString());
                body.put("quantity", Integer.parseInt(quantity.getText().toString()));
                body.put("specifications", specs.getText().toString());
                body.put("deliveryLocation", location.getText().toString());
                body.put("desiredLeadTimeDays", 7);
            } catch (Exception ignored) {
                return;
            }
            apiClient.request("POST", "/api/v1/public/b2b/quotes", body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> {
                            Toast.makeText(FeatureActivity.this, "Demande B2B envoyée.", Toast.LENGTH_SHORT).show();
                            showB2B();
                        });
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(submit);
        Button quotes = button("Mes demandes B2B", false);
        quotes.setOnClickListener(view -> showB2BQuotes());
        content.addView(quotes);
    }

    private void showTracking() {
        content.removeAllViews();
        addTitle("Suivre une commande");
        EditText number = input("Numéro de commande", "");
        content.addView(number);
        Button search = button("Rechercher", true);
        search.setOnClickListener(view -> {
            loading("Recherche…");
            apiClient.request("GET",
                "/api/v1/public/orders/lookup/" + number.getText().toString(),
                null,
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        try {
                            JSONObject order = new JSONObject(response).optJSONObject("order");
                            runOnUiThread(() -> {
                                content.removeAllViews();
                                addTitle("Résultat");
                                content.addView(text(
                                    order == null ? "Commande introuvable." : order.optString("status"),
                                    17,
                                    R.color.textPrimary,
                                    true
                                ));
                            });
                        } catch (JSONException error) {
                            runOnUiThread(() -> error("Résultat invalide."));
                        }
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(search);
    }

    private void showSecurity() {
        if (sessionStore.getToken().isEmpty()) {
            showAuth(false, "security");
            return;
        }
        content.removeAllViews();
        addTitle("Mot de passe");
        EditText current = input("Mot de passe actuel", "");
        EditText next = input("Nouveau mot de passe", "");
        current.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        next.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        content.addView(current);
        content.addView(next);
        Button change = button("Changer le mot de passe", true);
        change.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("currentPassword", current.getText().toString());
                body.put("newPassword", next.getText().toString());
            } catch (JSONException ignored) {
                return;
            }
            apiClient.request("POST", "/api/v1/client/auth/change-password",
                body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> Toast.makeText(
                            FeatureActivity.this,
                            "Mot de passe changé.",
                            Toast.LENGTH_SHORT
                        ).show());
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(change);
        Button sessions = button("Voir les appareils connectés", false);
        sessions.setOnClickListener(view -> showSessions());
        content.addView(sessions);
    }

    private void showSessions() {
        loading("Chargement des sessions…");
        apiClient.request("GET", "/api/v1/client/sessions", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONArray sessions = new JSONObject(response).optJSONArray("sessions");
                        runOnUiThread(() -> renderSessions(sessions));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Sessions invalides."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderSessions(JSONArray sessions) {
        content.removeAllViews();
        addTitle("Appareils connectés");
        if (sessions == null || sessions.length() == 0) {
            content.addView(text("Aucune session.", 14, R.color.textSecondary, false));
            return;
        }
        for (int i = 0; i < sessions.length(); i++) {
            JSONObject session = sessions.optJSONObject(i);
            if (session == null) continue;
            LinearLayout card = card();
            card.addView(text(
                session.optString("deviceLabel"),
                15,
                R.color.textPrimary,
                true
            ));
            card.addView(text(
                session.optBoolean("isCurrent") ? "Cet appareil" : "Autre appareil",
                12,
                R.color.textSecondary,
                false
            ));
            if (!session.optBoolean("isCurrent")) {
                Button revoke = button("Déconnecter", false);
                revoke.setOnClickListener(view -> {
                    apiClient.request("DELETE",
                        "/api/v1/client/sessions/" + session.optString("id"),
                        null,
                        new ApiClient.Callback<String>() {
                            @Override public void onSuccess(String response) {
                                runOnUiThread(() -> showSessions());
                            }
                            @Override public void onError(String message) {
                                runOnUiThread(() -> error(message));
                            }
                        });
                });
                card.addView(revoke);
            }
            content.addView(card);
        }
    }

    private void showCompare() {
        loading("Préparation de la comparaison…");
        getSnapshot(snapshot -> {
            summary = snapshot;
            content.removeAllViews();
            addTitle("Comparer deux produits");
            for (CatalogSnapshotParser.ProductItem product : snapshot.getProducts()) {
                Button select = button(product.getName(), false);
                select.setOnClickListener(view -> {
                    if (compareIds.contains(product.getId())) {
                        compareIds.remove(product.getId());
                    } else if (compareIds.size() < 3) {
                        compareIds.add(product.getId());
                    }
                    renderComparison(snapshot);
                });
                content.addView(select);
            }
        });
    }

    private void renderComparison(CatalogSnapshotParser.CatalogSummary snapshot) {
        content.removeAllViews();
        addTitle("Comparaison");
        if (compareIds.size() < 2) {
            content.addView(text("Sélectionnez deux produits.", 14, R.color.textSecondary, false));
            Button vider = button("Vider", false);
            vider.setOnClickListener(view -> {
                compareIds.clear();
                showCompare();
            });
            content.addView(vider);
            showCompare();
            return;
        }
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ));
        for (String id : compareIds) {
            CatalogSnapshotParser.ProductItem product = findProduct(id);
            if (product != null) {
                row.addView(comparisonCard(product));
            }
        }
        content.addView(row);
        Button vider = button("Vider", false);
        vider.setOnClickListener(view -> {
            compareIds.clear();
            showCompare();
        });
        content.addView(vider);
    }

    private LinearLayout comparisonCard(CatalogSnapshotParser.ProductItem product) {
        LinearLayout card = card();
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            0,
            LinearLayout.LayoutParams.WRAP_CONTENT,
            1
        );
        card.setLayoutParams(params);
        card.addView(text(product.getName(), 15, R.color.textPrimary, true));
        card.addView(text(formatPrice(product.getPrice()), 16, R.color.blue, true));
        card.addView(text(product.getBrand(), 12, R.color.textSecondary, false));
        card.addView(text(product.getCategory(), 12, R.color.textSecondary, false));
        card.addView(text(String.format(Locale.FRANCE, "★ %.1f", product.getRating()),
            12, R.color.textSecondary, false));
        return card;
    }

    private void showHelp() {
        content.removeAllViews();
        addTitle("Assistant intelligent");
        EditText question = input("Posez votre question", "");
        content.addView(question);
        Button ask = button("Demander", true);
        TextView answer = text("", 15, R.color.textPrimary, false);
        content.addView(answer);
        ask.setOnClickListener(view -> {
            String query = question.getText().toString().toLowerCase(Locale.FRANCE);
            if (query.contains("compte")) {
                answer.setText("Un compte est requis pour commander, suivre une livraison, accéder à la bibliothèque et utiliser les services B2B.");
            } else if (query.contains("prix") || query.contains("tarif")) {
                answer.setText("Les prix sont affichés dans le catalogue. Utilisez le filtre Prix bas pour comparer rapidement.");
            } else if (query.contains("boutique") || query.contains("ville")) {
                answer.setText("Les boutiques sont disponibles dans l’onglet Boutiques avec leurs villes, coordonnées et catalogues.");
            } else {
                answer.setText("Vous pouvez demander les prix, les boutiques, les villes, les promotions ou les règles de compte.");
            }
        });
        content.addView(ask);
    }

    private void showLocation() {
        content.removeAllViews();
        addTitle("Choisir une ville");
        for (String city : new String[]{"Antananarivo", "Fianarantsoa"}) {
            Button cityButton = button(city, false);
            cityButton.setOnClickListener(view -> {
                sessionStore.setLocation(city);
                Toast.makeText(this, "Ville sélectionnée : " + city, Toast.LENGTH_SHORT).show();
                finish();
            });
            content.addView(cityButton);
        }
    }

    private void showAfterSales() {
        content.removeAllViews();
        addTitle("SAV & retours");
        EditText orderId = input("Identifiant commande", "");
        EditText reason = input("Motif", "");
        content.addView(orderId);
        content.addView(reason);
        Button send = button("Ouvrir un dossier", true);
        send.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("orderId", orderId.getText().toString());
                body.put("type", "return");
                body.put("reason", reason.getText().toString());
            } catch (JSONException ignored) {
                return;
            }
            apiClient.request("POST", "/api/v1/client/after-sales", body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> Toast.makeText(
                            FeatureActivity.this,
                            "Dossier SAV créé.",
                            Toast.LENGTH_SHORT
                        ).show());
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(send);
    }

    /* ---------- Navigation par catégories (parité web) ---------- */

    private void showCategories() {
        loading("Chargement des catégories…");
        getSnapshot(snapshot -> {
            summary = snapshot;
            content.removeAllViews();
            addTitle("Catégories");

            // Regroupe les produits par catégorie (le parser ne contient pas
            // de liste de catégories dédiée, on en déduit depuis les produits).
            java.util.Map<String, java.util.List<CatalogSnapshotParser.ProductItem>> byCat =
                    new java.util.HashMap<>();
            for (CatalogSnapshotParser.ProductItem product : snapshot.getProducts()) {
                String cat = product.getCategory();
                if (cat == null || cat.isEmpty()) cat = "Non classée";
                byCat.computeIfAbsent(cat, k -> new java.util.ArrayList<>()).add(product);
            }

            java.util.List<String> sortedCats = new java.util.ArrayList<>(byCat.keySet());
            java.util.Collections.sort(sortedCats);

            for (String cat : sortedCats) {
                Button catButton = button(cat + " (" + byCat.get(cat).size() + ")", false);
                catButton.setOnClickListener(view -> showCategoryProducts(cat, byCat.get(cat)));
                content.addView(catButton);
            }
        });
    }

    private void showCategoryProducts(String category, java.util.List<CatalogSnapshotParser.ProductItem> products) {
        content.removeAllViews();
        addTitle(category);
        if (products.isEmpty()) {
            content.addView(text("Aucun produit dans cette catégorie.", 15, R.color.textSecondary, false));
            Button back = button("Retour aux catégories", false);
            back.setOnClickListener(view -> showCategories());
            content.addView(back);
            return;
        }
        for (CatalogSnapshotParser.ProductItem product : products) {
            content.addView(createCatalogCard(product));
        }
        Button back = button("Retour aux catégories", false);
        back.setOnClickListener(view -> showCategories());
        content.addView(back);
    }

    /* ---------- Écran Paramètres (parité web) ---------- */

    private void showSettings() {
        content.removeAllViews();
        addTitle("Paramètres");

        // Thème sombre/clair
        LinearLayout themeRow = new LinearLayout(this);
        themeRow.setOrientation(LinearLayout.HORIZONTAL);
        themeRow.setGravity(Gravity.CENTER_VERTICAL);
        themeRow.setLayoutParams(new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        ));
        themeRow.setPadding(0, dp(6), 0, dp(6));
        TextView themeLabel = text("Mode sombre", 15, R.color.textPrimary, false);
        themeLabel.setLayoutParams(new LinearLayout.LayoutParams(
                0, LinearLayout.LayoutParams.WRAP_CONTENT, 1
        ));
        Button themeToggle = button(sessionStore.getDarkMode() ? "☀ Clair" : "☾ Sombre", false);
        themeToggle.setOnClickListener(view -> {
            boolean next = !sessionStore.getDarkMode();
            sessionStore.setDarkMode(next);
            applyTheme(next);
            themeToggle.setText(next ? "☀ Clair" : "☾ Sombre");
            recreate();
        });
        themeRow.addView(themeLabel);
        themeRow.addView(themeToggle);
        content.addView(themeRow);

        // Informations application
        content.addView(text("TechBoutique Market — Application mobile", 15, R.color.textPrimary, true));
        content.addView(text("Version 1.0 · multi-boutiques Madagascar", 13, R.color.textSecondary, false));
        content.addView(text("Codes promo supportés : BIENVENUE10, TECH20, LIVRAISON0", 13, R.color.textSecondary, false));

        content.addView(text("", 10, R.color.textSecondary, false)); // espacement

        // Déconnexion
        if (!sessionStore.getToken().isEmpty()) {
            Button logout = button("Déconnexion", false);
            logout.setOnClickListener(view -> {
                sessionStore.clearAuth();
                cartManager.clear();
                apiClient.setBearerToken("");
                Toast.makeText(this, "Déconnecté.", Toast.LENGTH_SHORT).show();
                showAuth(false, "settings");
            });
            content.addView(logout);
        } else {
            Button login = button("Se connecter / Créer un compte", false);
            login.setOnClickListener(view -> showAuth(false, "settings"));
            content.addView(login);
        }
    }

    private void showReviews(String productId) {
        if (productId == null || productId.isEmpty()) {
            error("Produit introuvable.");
            return;
        }
        loading("Chargement des avis…");
        apiClient.request("GET", "/api/v1/public/products/" + productId + "/community",
            null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONObject root = new JSONObject(response);
                        JSONArray reviews = root.optJSONArray("reviews");
                        runOnUiThread(() -> renderReviews(productId, reviews));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Avis invalides."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderReviews(String productId, JSONArray reviews) {
        content.removeAllViews();
        addTitle("Avis clients");
        if (reviews == null || reviews.length() == 0) {
            content.addView(text("Aucun avis pour ce produit.", 14, R.color.textSecondary, false));
        } else {
            for (int i = 0; i < reviews.length(); i++) {
                JSONObject review = reviews.optJSONObject(i);
                if (review == null) continue;
                LinearLayout card = card();
                card.addView(text(review.optString("authorName"), 15, R.color.textPrimary, true));
                card.addView(text(
                    "★ " + review.optInt("rating", 0) + " · " + review.optString("title"),
                    13,
                    R.color.blue,
                    true
                ));
                card.addView(text(review.optString("comment"), 13, R.color.textSecondary, false));
                content.addView(card);
            }
        }
        if (sessionStore.getToken().isEmpty()) {
            Button login = button("Se connecter pour noter", true);
            login.setOnClickListener(view -> showAuth(false, "reviews"));
            content.addView(login);
            return;
        }
        EditText title = input("Titre de votre avis", "");
        EditText rating = input("Note de 1 à 5", "5");
        EditText comment = input("Commentaire", "");
        content.addView(title);
        content.addView(rating);
        content.addView(comment);
        Button submit = button("Publier l’avis", true);
        submit.setOnClickListener(view -> {
            JSONObject body = new JSONObject();
            try {
                body.put("title", title.getText().toString());
                body.put("rating", Integer.parseInt(rating.getText().toString()));
                body.put("comment", comment.getText().toString());
            } catch (Exception ignored) {
                return;
            }
            apiClient.request("POST",
                "/api/v1/client/products/" + productId + "/reviews",
                body.toString(),
                new ApiClient.Callback<String>() {
                    @Override public void onSuccess(String response) {
                        runOnUiThread(() -> {
                            Toast.makeText(FeatureActivity.this, "Avis publié.", Toast.LENGTH_SHORT).show();
                            showReviews(productId);
                        });
                    }
                    @Override public void onError(String message) {
                        runOnUiThread(() -> error(message));
                    }
                });
        });
        content.addView(submit);
    }

    private void showNotifications() {
        if (sessionStore.getToken().isEmpty()) {
            showAuth(false, "notifications");
            return;
        }
        loading("Chargement des notifications…");
        apiClient.request("GET", "/api/v1/client/notifications", null,
            new ApiClient.Callback<String>() {
                @Override public void onSuccess(String response) {
                    try {
                        JSONArray notifications = new JSONObject(response)
                            .optJSONArray("notifications");
                        runOnUiThread(() -> renderNotifications(notifications));
                    } catch (JSONException error) {
                        runOnUiThread(() -> error("Notifications invalides."));
                    }
                }
                @Override public void onError(String message) {
                    runOnUiThread(() -> error(message));
                }
            });
    }

    private void renderNotifications(JSONArray notifications) {
        content.removeAllViews();
        addTitle("Notifications");
        if (notifications == null || notifications.length() == 0) {
            content.addView(text("Aucune notification pour le moment.", 15, R.color.textSecondary, false));
            return;
        }
        for (int i = 0; i < notifications.length(); i++) {
            JSONObject notification = notifications.optJSONObject(i);
            if (notification == null) continue;
            LinearLayout card = card();
            card.addView(text(notification.optString("title"), 16, R.color.textPrimary, true));
            card.addView(text(notification.optString("body"), 13, R.color.textSecondary, false));
            content.addView(card);
        }
    }

    private LinearLayout createCatalogCard(CatalogSnapshotParser.ProductItem product) {
        LinearLayout card = card();
        card.setOnClickListener(view -> {
            Intent intent = new Intent(this, MainActivity.class);
            intent.putExtra("productId", product.getId());
            intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(intent);
        });
        ImageView image = imageView(dp(190));
        imageLoader.load(image, product.getImage());
        card.addView(image);
        card.addView(text(product.getBrand(), 11, R.color.blue, true));
        card.addView(text(product.getName(), 16, R.color.textPrimary, true));
        card.addView(text(formatPrice(product.getPrice()), 17, R.color.blue, true));
        return card;
    }

    private void getSnapshot(SnapshotCallback callback) {
        apiClient.getPublicSnapshot(new ApiClient.Callback<String>() {
            @Override public void onSuccess(String response) {
                try {
                    CatalogSnapshotParser.CatalogSummary parsed =
                        CatalogSnapshotParser.parse(response);
                    runOnUiThread(() -> callback.onSnapshot(parsed));
                } catch (JSONException error) {
                    runOnUiThread(() -> error("Catalogue invalide."));
                }
            }
            @Override public void onError(String message) {
                runOnUiThread(() -> error(message));
            }
        });
    }

    private CatalogSnapshotParser.ProductItem findProduct(String productId) {
        if (summary == null) return null;
        for (CatalogSnapshotParser.ProductItem product : summary.getProducts()) {
            if (product.getId().equals(productId)) return product;
        }
        return null;
    }

    private CatalogSnapshotParser.VariantItem findVariant(String variantId) {
        if (summary == null) return null;
        for (CatalogSnapshotParser.VariantItem variant : summary.getVariants()) {
            if (variant.getId().equals(variantId)) return variant;
        }
        return null;
    }

    private void startMode(String target) {
        Intent intent = new Intent(this, FeatureActivity.class);
        intent.putExtra("mode", target);
        startActivity(intent);
    }

    private void loading(String label) {
        content.removeAllViews();
        content.addView(text(label, 15, R.color.textSecondary, false));
    }

    private void error(String message) {
        content.removeAllViews();
        content.addView(text(message, 15, R.color.textPrimary, true));
    }

    private void addTitle(String label) {
        content.addView(text(label, 22, R.color.textPrimary, true));
    }

    private LinearLayout card() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(14), dp(14), dp(14), dp(14));
        GradientDrawable background = new GradientDrawable();
        background.setColor(Color.WHITE);
        background.setCornerRadius(dp(18));
        card.setBackground(background);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        params.setMargins(0, 0, 0, dp(12));
        card.setLayoutParams(params);
        return card;
    }

    private TextView text(String value, float size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(ContextCompat.getColor(this, color));
        view.setTypeface(view.getTypeface(), bold
            ? android.graphics.Typeface.BOLD
            : android.graphics.Typeface.NORMAL);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        params.setMargins(0, dp(6), 0, 0);
        view.setLayoutParams(params);
        return view;
    }

    private EditText input(String hint, String value) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setText(value);
        input.setTextColor(ContextCompat.getColor(this, R.color.textPrimary));
        input.setHintTextColor(ContextCompat.getColor(this, R.color.textSecondary));
        input.setBackgroundResource(R.drawable.search_field);
        input.setPadding(dp(14), dp(12), dp(14), dp(12));
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        );
        params.setMargins(0, dp(10), 0, 0);
        input.setLayoutParams(params);
        return input;
    }

    private Button button(String label, boolean primary) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setTextColor(ContextCompat.getColor(
            this,
            primary ? R.color.white : R.color.textPrimary
        ));
        button.setBackgroundResource(primary
            ? R.drawable.detail_button
            : R.drawable.detail_secondary_button);
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            dp(48)
        );
        params.setMargins(0, dp(10), 0, 0);
        button.setLayoutParams(params);
        return button;
    }

    private ImageView imageView(int height) {
        ImageView image = new ImageView(this);
        image.setLayoutParams(new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            height
        ));
        image.setScaleType(ImageView.ScaleType.CENTER_CROP);
        image.setBackgroundColor(Color.parseColor("#E9EDF3"));
        image.setClipToOutline(true);
        return image;
    }

    private List<String> parseStringArray(String json) {
        List<String> result = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(json);
            for (int i = 0; i < array.length(); i++) result.add(array.optString(i));
        } catch (JSONException ignored) {
        }
        return result;
    }

    private String formatPrice(double price) {
        NumberFormat currency = NumberFormat.getInstance(Locale.FRANCE);
        return currency.format(Math.round(price)) + " Ar";
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private interface SnapshotCallback {
        void onSnapshot(CatalogSnapshotParser.CatalogSummary snapshot);
    }

    private void applyTheme(boolean dark) {
        int mode = dark
                ? androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_YES
                : androidx.appcompat.app.AppCompatDelegate.MODE_NIGHT_NO;
        androidx.appcompat.app.AppCompatDelegate.setDefaultNightMode(mode);
    }

    @Override
    protected void onDestroy() {
        apiClient.close();
        imageLoader.close();
        super.onDestroy();
    }
}
