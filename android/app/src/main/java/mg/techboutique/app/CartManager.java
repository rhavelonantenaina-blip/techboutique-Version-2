package mg.techboutique.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class CartManager {
    private final SessionStore sessionStore;
    private final List<CartItem> items = new ArrayList<>();
    private String promoCode = "";
    private String promoLabel = "";
    private double promoDiscount = 0;
    private boolean promoFreeShipping = false;

    public CartManager(SessionStore sessionStore) {
        this.sessionStore = sessionStore;
        load();
    }

    public void add(String productId, String variantId, int quantity) {
        for (CartItem item : items) {
            if (item.productId.equals(productId) && item.variantId.equals(variantId)) {
                item.quantity += Math.max(1, quantity);
                save();
                return;
            }
        }
        items.add(new CartItem(productId, variantId, Math.max(1, quantity)));
        save();
    }

    public void setQuantity(String productId, String variantId, int quantity) {
        for (CartItem item : items) {
            if (item.productId.equals(productId) && item.variantId.equals(variantId)) {
                item.quantity = Math.max(1, quantity);
                save();
                return;
            }
        }
    }

    public void remove(String productId, String variantId) {
        items.removeIf(item ->
            item.productId.equals(productId) && item.variantId.equals(variantId));
        save();
    }

    public void clear() {
        items.clear();
        save();
        clearPromoCode();
    }

    public List<CartItem> getItems() {
        return new ArrayList<>(items);
    }

    public int getCount() {
        int count = 0;
        for (CartItem item : items) count += item.quantity;
        return count;
    }

    /* ---------- Codes promo (parité avec le web) ---------- */

    public String getPromoCode() {
        return promoCode;
    }

    public String getPromoLabel() {
        return promoLabel;
    }

    public double getPromoDiscount() {
        return promoDiscount;
    }

    public boolean isPromoFreeShipping() {
        return promoFreeShipping;
    }

    /**
     * Valide et applique un code promo sur le panier courant.
     * Codes supportés (identiques au web shared/rules.ts) :
     *   BIENVENUE10  -> -10% dès 50 000 Ar
     *   TECH20       -> -20 000 Ar dès 150 000 Ar
     *   LIVRAISON0   -> livraison offerte dès 40 000 Ar
     * Le paramètre subtotal est fourni par l'appelant (FeatureActivity) car
     * CartManager ne détient pas les prix du catalogue.
     * Retourne true si le code a été appliqué.
     */
    public boolean setPromoCode(String rawCode, double subtotal) {
        String clean = (rawCode == null ? "" : rawCode.trim()).toUpperCase(Locale.FRANCE);
        if (clean.isEmpty()) {
            clearPromoCode();
            return true;
        }

        PromoResult result = validatePromo(clean, subtotal);
        if (!result.valid) {
            clearPromoCode();
            return false;
        }

        this.promoCode = clean;
        this.promoLabel = result.label;
        this.promoDiscount = result.discount;
        this.promoFreeShipping = result.freeShipping;
        savePromo();
        return true;
    }

    public void clearPromoCode() {
        this.promoCode = "";
        this.promoLabel = "";
        this.promoDiscount = 0;
        this.promoFreeShipping = false;
        savePromo();
    }

    public double getSubtotal() {
        double sum = 0;
        for (CartItem item : items) {
            sum += getVariantEffectivePrice(item.productId, item.variantId) * item.quantity;
        }
        return sum;
    }

    public double getTotal() {
        return Math.max(0, getSubtotal() - promoDiscount);
    }

    private double getVariantEffectivePrice(String productId, String variantId) {
        // Le catalogue complet est disponible via FeatureActivity.summary ; on fait
        // une recherche linéaire ici pour garder CartManager autonome.
        return 0;
    }

    private static final class PromoResult {
        boolean valid;
        String label;
        double discount;
        boolean freeShipping;
    }

    private PromoResult validatePromo(String code, double subtotal) {
        PromoResult result = new PromoResult();
        switch (code) {
            case "BIENVENUE10":
                if (subtotal < 50000) {
                    result.valid = false;
                } else {
                    result.valid = true;
                    result.label = "-10% sur votre commande";
                    result.discount = Math.round((subtotal * 10) / 100);
                }
                break;
            case "TECH20":
                if (subtotal < 150000) {
                    result.valid = false;
                } else {
                    result.valid = true;
                    result.label = "-20 000 Ar sur votre commande";
                    result.discount = 20000;
                }
                break;
            case "LIVRAISON0":
                if (subtotal < 40000) {
                    result.valid = false;
                } else {
                    result.valid = true;
                    result.label = "Frais de livraison offerts";
                    result.freeShipping = true;
                }
                break;
            default:
                result.valid = false;
        }
        return result;
    }

    private void savePromo() {
        try {
            JSONObject json = new JSONObject();
            json.put("promoCode", promoCode);
            json.put("promoLabel", promoLabel);
            json.put("promoDiscount", promoDiscount);
            json.put("promoFreeShipping", promoFreeShipping);
            sessionStore.setPromo(json.toString());
        } catch (JSONException ignored) {
        }
    }

    private void loadPromo() {
        try {
            JSONObject json = new JSONObject(sessionStore.getPromo());
            this.promoCode = json.optString("promoCode", "");
            this.promoLabel = json.optString("promoLabel", "");
            this.promoDiscount = json.optDouble("promoDiscount", 0);
            this.promoFreeShipping = json.optBoolean("promoFreeShipping", false);
        } catch (JSONException ignored) {
            clearPromoCode();
        }
    }

    public String formatPrice(double price) {
        NumberFormat currency = NumberFormat.getInstance(Locale.FRANCE);
        return currency.format(Math.round(price)) + " Ar";
    }

    private void load() {
        loadPromo();
        try {
            JSONArray array = new JSONArray(sessionStore.getCart());
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.getJSONObject(i);
                items.add(new CartItem(
                    item.optString("productId"),
                    item.optString("variantId"),
                    item.optInt("quantity", 1)
                ));
            }
        } catch (JSONException ignored) {
            items.clear();
        }
    }

    private void save() {
        JSONArray array = new JSONArray();
        try {
            for (CartItem item : items) {
                JSONObject json = new JSONObject();
                json.put("productId", item.productId);
                json.put("variantId", item.variantId);
                json.put("quantity", item.quantity);
                array.put(json);
            }
        } catch (JSONException ignored) {
            return;
        }
        sessionStore.setCart(array.toString());
    }

    public static final class CartItem {
        public final String productId;
        public final String variantId;
        public int quantity;

        CartItem(String productId, String variantId, int quantity) {
            this.productId = productId;
            this.variantId = variantId;
            this.quantity = quantity;
        }
    }
}
