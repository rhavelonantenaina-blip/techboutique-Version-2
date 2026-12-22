package mg.techboutique.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.ImageView;

import java.io.IOException;
import java.io.InputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ImageLoader {
    private final ExecutorService executor = Executors.newFixedThreadPool(3);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final LruCache<String, Bitmap> cache =
        new LruCache<>(12 * 1024 * 1024);

    public void load(ImageView imageView, String imageUrl) {
        imageView.setTag(imageUrl);
        Bitmap cached = cache.get(imageUrl);
        if (cached != null) {
            imageView.setImageBitmap(cached);
            return;
        }

        WeakReference<ImageView> reference = new WeakReference<>(imageView);
        executor.execute(() -> {
            Bitmap bitmap = download(resolveUrl(imageUrl));
            mainHandler.post(() -> {
                ImageView target = reference.get();
                if (target == null || !imageUrl.equals(target.getTag())) return;
                if (bitmap != null) {
                    cache.put(imageUrl, bitmap);
                    target.setImageBitmap(bitmap);
                }
            });
        });
    }

    private String resolveUrl(String imageUrl) {
        if (imageUrl == null || imageUrl.trim().isEmpty()) return "";
        String normalized = imageUrl.trim();
        if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
            return normalized;
        }
        if (normalized.startsWith("data:")) return "";
        return ApiConfig.endpoint(normalized.startsWith("/") ? normalized : "/" + normalized);
    }

    private Bitmap download(String urlValue) {
        if (urlValue.isEmpty()) return null;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(urlValue).openConnection();
            connection.setConnectTimeout(10_000);
            connection.setReadTimeout(15_000);
            connection.setRequestProperty("Accept", "image/*");
            connection.setRequestProperty("User-Agent", "TechBoutique-Native-Android");
            if (connection.getResponseCode() < 200 || connection.getResponseCode() >= 300) {
                return null;
            }
            try (InputStream stream = connection.getInputStream()) {
                return BitmapFactory.decodeStream(stream);
            }
        } catch (IOException error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    public void close() {
        executor.shutdownNow();
    }
}
