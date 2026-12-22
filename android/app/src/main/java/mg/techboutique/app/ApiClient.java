package mg.techboutique.app;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.File;
import java.io.FileOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ApiClient {
    public interface Callback<T> {
        void onSuccess(T value);
        void onError(String message);
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private String bearerToken;

    public void getPublicSnapshot(Callback<String> callback) {
        request("GET", "/api/v1/public/snapshot", null, callback);
    }

    public void setBearerToken(String bearerToken) {
        this.bearerToken = bearerToken;
    }

    public void downloadToFile(
        String path,
        File destination,
        Callback<File> callback
    ) {
        executor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(ApiConfig.endpoint(path)).openConnection();
                connection.setRequestMethod("GET");
                connection.setConnectTimeout(15_000);
                connection.setReadTimeout(30_000);
                connection.setRequestProperty("User-Agent", "TechBoutique-Native-Android");
                if (bearerToken != null && !bearerToken.trim().isEmpty()) {
                    connection.setRequestProperty("Authorization", "Bearer " + bearerToken);
                }
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) {
                    callback.onError("Téléchargement refusé (" + status + ").");
                    return;
                }
                try (
                    InputStream input = connection.getInputStream();
                    FileOutputStream output = new FileOutputStream(destination)
                ) {
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = input.read(buffer)) != -1) output.write(buffer, 0, read);
                }
                callback.onSuccess(destination);
            } catch (IOException error) {
                callback.onError("Téléchargement impossible : " + error.getMessage());
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    public void request(
        String method,
        String path,
        String jsonBody,
        Callback<String> callback
    ) {
        executor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(ApiConfig.endpoint(path)).openConnection();
                connection.setRequestMethod(method);
                connection.setConnectTimeout(15_000);
                connection.setReadTimeout(15_000);
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("User-Agent", "TechBoutique-Native-Android");
                if (bearerToken != null && !bearerToken.trim().isEmpty()) {
                    connection.setRequestProperty("Authorization", "Bearer " + bearerToken);
                }

                if (jsonBody != null) {
                    byte[] body = jsonBody.getBytes(StandardCharsets.UTF_8);
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                    connection.setFixedLengthStreamingMode(body.length);
                    connection.getOutputStream().write(body);
                }

                int status = connection.getResponseCode();
                InputStream stream = status >= 200 && status < 300
                    ? connection.getInputStream()
                    : connection.getErrorStream();
                String response = readStream(stream);
                if (status < 200 || status >= 300) {
                    callback.onError("Erreur API " + status + " : " + response);
                    return;
                }
                callback.onSuccess(response);
            } catch (IOException error) {
                callback.onError("Connexion au serveur impossible : " + error.getMessage());
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    private String readStream(InputStream stream) throws IOException {
        if (stream == null) return "";
        try (BufferedReader reader = new BufferedReader(
            new InputStreamReader(stream, StandardCharsets.UTF_8)
        )) {
            StringBuilder result = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) result.append(line);
            return result.toString();
        }
    }

    public void close() {
        executor.shutdownNow();
    }
}
