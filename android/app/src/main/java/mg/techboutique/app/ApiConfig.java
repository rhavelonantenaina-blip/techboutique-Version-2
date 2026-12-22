package mg.techboutique.app;

public final class ApiConfig {
    public static final String API_BASE_URL = normalize(BuildConfig.TECHBOUTIQUE_API_BASE_URL);

    private ApiConfig() {}

    public static String endpoint(String path) {
        String normalizedPath = path.startsWith("/") ? path : "/" + path;
        return API_BASE_URL + normalizedPath;
    }

    private static String normalize(String value) {
        String normalized = value == null ? "" : value.trim();
        while (normalized.endsWith("/")) {
            normalized = normalized.substring(0, normalized.length() - 1);
        }
        return normalized;
    }
}
