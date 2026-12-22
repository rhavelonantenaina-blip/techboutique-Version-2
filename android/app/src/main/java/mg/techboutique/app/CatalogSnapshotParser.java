package mg.techboutique.app;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public final class CatalogSnapshotParser {
    private CatalogSnapshotParser() {}

    public static CatalogSummary parse(String json) throws JSONException {
        JSONObject root = new JSONObject(json);
        Map<String, String> storeNames = new HashMap<>();
        List<StoreItem> stores = new ArrayList<>();
        JSONArray storeArray = root.optJSONArray("stores");
        if (storeArray != null) {
            for (int i = 0; i < storeArray.length(); i++) {
                JSONObject store = storeArray.getJSONObject(i);
                String id = store.optString("id");
                String name = store.optString("name");
                storeNames.put(id, name);
                stores.add(new StoreItem(
                    id,
                    name,
                    store.optString("city"),
                    store.optString("specialty"),
                    store.optString("phone"),
                    store.optString("image")
                ));
            }
        }

        Map<String, Double> minPrices = new HashMap<>();
        Map<String, Double> originalPrices = new HashMap<>();
        List<VariantItem> variantItems = new ArrayList<>();
        JSONArray variants = root.optJSONArray("variants");
        if (variants != null) {
            for (int i = 0; i < variants.length(); i++) {
                JSONObject variant = variants.getJSONObject(i);
                String productId = variant.optString("productId");
                double price = variant.optDouble("price", 0);
                double promoPrice = variant.optDouble("promoPrice", 0);
                double effectivePrice = promoPrice > 0 && promoPrice < price ? promoPrice : price;
                variantItems.add(new VariantItem(
                    variant.optString("id"),
                    productId,
                    variant.optString("name"),
                    variant.optString("sku"),
                    price,
                    promoPrice,
                    variant.optDouble("stock", 0)
                ));
                Double current = minPrices.get(productId);
                if (current == null || effectivePrice < current) {
                    minPrices.put(productId, effectivePrice);
                }
                Double originalCurrent = originalPrices.get(productId);
                if (originalCurrent == null || price < originalCurrent) {
                    originalPrices.put(productId, price);
                }
            }
        }

        List<ProductItem> products = new ArrayList<>();
        JSONArray productArray = root.optJSONArray("products");
        if (productArray != null) {
            for (int i = 0; i < productArray.length(); i++) {
                JSONObject product = productArray.getJSONObject(i);
                String id = product.optString("id");
                String storeId = product.optString("storeId");
                double price = minPrices.containsKey(id)
                    ? minPrices.get(id)
                    : product.optDouble("price", 0);
                double originalPrice = originalPrices.containsKey(id)
                    ? originalPrices.get(id)
                    : price;
                products.add(new ProductItem(
                    id,
                    product.optString("name"),
                    storeNames.containsKey(storeId) ? storeNames.get(storeId) : "Boutique",
                    price,
                    originalPrice,
                    firstImage(product.optJSONArray("images")),
                    product.optString("description"),
                    product.optString("brand"),
                    category(product),
                    product.optDouble("rating", 0),
                    product.optInt("reviewCount", 0),
                    product.optBoolean("isNew", false)
                ));
            }
        }

        return new CatalogSummary(
            root.optString("version"),
            stores,
            products,
            variantItems
        );
    }

    public static final class CatalogSummary {
        private final String version;
        private final List<StoreItem> stores;
        private final List<ProductItem> products;
        private final List<VariantItem> variants;

        CatalogSummary(
            String version,
            List<StoreItem> stores,
            List<ProductItem> products,
            List<VariantItem> variants
        ) {
            this.version = version;
            this.stores = Collections.unmodifiableList(stores);
            this.products = Collections.unmodifiableList(products);
            this.variants = Collections.unmodifiableList(variants);
        }

        public String getVersion() {
            return version;
        }

        public List<StoreItem> getStores() {
            return stores;
        }

        public List<ProductItem> getProducts() {
            return products;
        }

        public List<VariantItem> getVariants() {
            return variants;
        }
    }

    public static final class VariantItem {
        private final String id;
        private final String productId;
        private final String name;
        private final String sku;
        private final double price;
        private final double promoPrice;
        private final double stock;

        VariantItem(
            String id,
            String productId,
            String name,
            String sku,
            double price,
            double promoPrice,
            double stock
        ) {
            this.id = id;
            this.productId = productId;
            this.name = name;
            this.sku = sku;
            this.price = price;
            this.promoPrice = promoPrice;
            this.stock = stock;
        }

        public String getId() { return id; }
        public String getProductId() { return productId; }
        public String getName() { return name; }
        public String getSku() { return sku; }
        public double getPrice() { return price; }
        public double getPromoPrice() { return promoPrice; }
        public double getStock() { return stock; }
        public double getEffectivePrice() {
            return promoPrice > 0 && promoPrice < price ? promoPrice : price;
        }
    }

    public static final class StoreItem {
        private final String id;
        private final String name;
        private final String city;
        private final String specialty;
        private final String phone;
        private final String image;

        StoreItem(String id, String name, String city, String specialty, String phone, String image) {
            this.id = id;
            this.name = name;
            this.city = city;
            this.specialty = specialty;
            this.phone = phone;
            this.image = image;
        }

        public String getId() { return id; }
        public String getName() { return name; }
        public String getCity() { return city; }
        public String getSpecialty() { return specialty; }
        public String getPhone() { return phone; }
        public String getImage() { return image; }
    }

    public static final class ProductItem {
        private final String id;
        private final String name;
        private final String storeName;
        private final double price;
        private final double originalPrice;
        private final String image;
        private final String description;
        private final String brand;
        private final String category;
        private final double rating;
        private final int reviewCount;
        private final boolean isNew;

        ProductItem(
            String id,
            String name,
            String storeName,
            double price,
            double originalPrice,
            String image,
            String description,
            String brand,
            String category,
            double rating,
            int reviewCount,
            boolean isNew
        ) {
            this.id = id;
            this.name = name;
            this.storeName = storeName;
            this.price = price;
            this.originalPrice = originalPrice;
            this.image = image;
            this.description = description;
            this.brand = brand;
            this.category = category;
            this.rating = rating;
            this.reviewCount = reviewCount;
            this.isNew = isNew;
        }

        public String getId() { return id; }
        public String getName() { return name; }
        public String getStoreName() { return storeName; }
        public double getPrice() { return price; }
        public double getOriginalPrice() { return originalPrice; }
        public String getImage() { return image; }
        public String getDescription() { return description; }
        public String getBrand() { return brand; }
        public String getCategory() { return category; }
        public double getRating() { return rating; }
        public int getReviewCount() { return reviewCount; }
        public boolean isNew() { return isNew; }
        public boolean isPromo() {
            return originalPrice > price && price > 0;
        }
    }

    private static String firstImage(JSONArray images) throws JSONException {
        if (images == null) return "";
        for (int i = 0; i < images.length(); i++) {
            String image = images.optString(i).trim();
            if (!image.isEmpty()) return image;
        }
        return "";
    }

    private static String category(JSONObject product) {
        JSONObject attributes = product.optJSONObject("attributes");
        if (attributes != null) {
            String category = attributes.optString("categorie");
            if (!category.trim().isEmpty()) return category;
        }
        return product.optString("categoryId");
    }
}
