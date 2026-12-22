package mg.techboutique.app;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

public final class SessionStore {
    private static final String PREFS = "techboutique_native_session";
    private static final String TOKEN = "client_bearer_token";
    private static final String ACCOUNT = "client_account";
    private static final String CUSTOMER = "client_customer";
    private static final String CART = "cart_items";
    private static final String FAVORITES = "favorite_product_ids";
    private static final String LOCATION = "selected_location";
    private static final String DARK_MODE = "dark_mode";
    private static final String NOTIFICATION_COUNT = "notification_count";
    private static final String PROMO = "applied_promo";

    private SharedPreferences preferences;
    private boolean preferencesAvailable;

    public SessionStore(Context context) {
        preferencesAvailable = false;
        try {
            this.preferences = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            this.preferencesAvailable = true;
        } catch (IllegalStateException error) {
            // Bloqué par le système (ex: Vivo avant déverrouillage d'écran).
            this.preferences = null;
            this.preferencesAvailable = false;
        }
    }

    public String getToken() {
        if (!preferencesAvailable) return "";
        return preferences.getString(TOKEN, "");
    }

    public void setToken(String token) {
        preferences.edit().putString(TOKEN, token == null ? "" : token).apply();
    }

    public JSONObject getAccount() {
        if (!preferencesAvailable) return null;
        return parse(preferences.getString(ACCOUNT, ""));
    }

    public void setAccount(JSONObject account) {
        preferences.edit().putString(ACCOUNT, account == null ? "" : account.toString()).apply();
    }

    public JSONObject getCustomer() {
        if (!preferencesAvailable) return null;
        return parse(preferences.getString(CUSTOMER, ""));
    }

    public void setCustomer(JSONObject customer) {
        preferences.edit().putString(CUSTOMER, customer == null ? "" : customer.toString()).apply();
    }

    public String getCart() {
        if (!preferencesAvailable) return "[]";
        return preferences.getString(CART, "[]");
    }

    public void setCart(String cartJson) {
        preferences.edit().putString(CART, cartJson).apply();
    }

    public String getFavorites() {
        if (!preferencesAvailable) return "[]";
        return preferences.getString(FAVORITES, "[]");
    }

    public void setFavorites(String favoritesJson) {
        preferences.edit().putString(FAVORITES, favoritesJson).apply();
    }

    public String getLocation() {
        if (!preferencesAvailable) return "Antananarivo";
        return preferences.getString(LOCATION, "Antananarivo");
    }

    public void setLocation(String location) {
        preferences.edit().putString(LOCATION, location).apply();
    }

    public String getPromo() {
        if (!preferencesAvailable) return "{}";
        return preferences.getString(PROMO, "{}");
    }

    public void setPromo(String promoJson) {
        preferences.edit().putString(PROMO, promoJson == null ? "{}" : promoJson).apply();
    }

    public boolean getDarkMode() {
        if (!preferencesAvailable) return false;
        return preferences.getBoolean(DARK_MODE, false);
    }

    public void setDarkMode(boolean enabled) {
        preferences.edit().putBoolean(DARK_MODE, enabled).apply();
    }

    public int getNotificationCount() {
        if (!preferencesAvailable) return 0;
        return preferences.getInt(NOTIFICATION_COUNT, 0);
    }

    public void setNotificationCount(int count) {
        preferences.edit().putInt(NOTIFICATION_COUNT, count).apply();
    }

    public void incrementNotificationCount() {
        int count = getNotificationCount() + 1;
        setNotificationCount(count);
    }

    public void clearAuth() {
        if (!preferencesAvailable) return;
        preferences.edit()
            .remove(TOKEN)
            .remove(ACCOUNT)
            .remove(CUSTOMER)
            .apply();
    }

    private JSONObject parse(String json) {
        if (json == null || json.trim().isEmpty()) return null;
        try {
            return new JSONObject(json);
        } catch (JSONException error) {
            return null;
        }
    }
}
