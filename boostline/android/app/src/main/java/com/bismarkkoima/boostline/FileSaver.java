package com.bismarkkoima.boostline;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import java.io.IOException;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** Lets the page write files into the phone's Downloads folder, and pictures into its gallery, a piece at a time so big ones fit in memory. */
public class FileSaver {
    private static final class Open {
        Uri uri;
        OutputStream out;
        String name;
        String folder;
    }

    private final ContentResolver resolver;
    private final Map<String, Open> open = new HashMap<>();

    FileSaver(ContentResolver resolver) {
        this.resolver = resolver;
    }

    /** Keeps only characters that are safe in a file name, with no path parts. */
    static String safeName(String name) {
        String s = name.replaceAll("[^A-Za-z0-9._ -]", "-").replaceAll("^[. ]+", "");
        if (s.length() > 80) s = s.substring(s.length() - 80);
        return s.isEmpty() ? "boostline" : s;
    }

    @JavascriptInterface
    public synchronized String begin(String name, String mime) {
        Open o = new Open();
        o.name = safeName(name);
        boolean picture = mime.startsWith("image/");
        o.folder = picture ? "Pictures/Boostline" : "Downloads/Boostline";
        Uri where = picture ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Downloads.EXTERNAL_CONTENT_URI;
        try {
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.DISPLAY_NAME, o.name);
            // a generic type stops Android from adding a second ending to .glb and .stl names
            v.put(MediaStore.MediaColumns.MIME_TYPE, picture || mime.equals("application/json") ? mime : "application/octet-stream");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, picture ? "Pictures/Boostline" : "Download/Boostline");
            v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            try {
                o.uri = resolver.insert(where, v);
            } catch (IllegalArgumentException e) {
                if (picture) { // the gallery does not know this kind of picture: keep it as a plain download
                    o.folder = "Downloads/Boostline";
                    v.put(MediaStore.MediaColumns.MIME_TYPE, "application/octet-stream");
                    v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/Boostline");
                } else { // type refused: let the phone work it out from the name
                    v.remove(MediaStore.MediaColumns.MIME_TYPE);
                }
                o.uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            }
            if (o.uri == null) return "";
            o.out = resolver.openOutputStream(o.uri);
            if (o.out == null) return "";
        } catch (IOException | RuntimeException e) {
            drop(o);
            return "";
        }
        String id = UUID.randomUUID().toString();
        open.put(id, o);
        return id;
    }

    @JavascriptInterface
    public synchronized boolean write(String id, String base64) {
        Open o = open.get(id);
        if (o == null) return false;
        try {
            o.out.write(Base64.decode(base64, Base64.DEFAULT));
            return true;
        } catch (IOException | IllegalArgumentException e) {
            open.remove(id);
            drop(o);
            return false;
        }
    }

    /** Closes the file and returns where it is, or an empty string if it failed. */
    @JavascriptInterface
    public synchronized String finish(String id) {
        Open o = open.remove(id);
        if (o == null) return "";
        try {
            o.out.close();
            ContentValues v = new ContentValues();
            v.put(MediaStore.MediaColumns.IS_PENDING, 0);
            resolver.update(o.uri, v, null, null);
            return o.folder + "/" + o.name;
        } catch (IOException | RuntimeException e) {
            drop(o);
            return "";
        }
    }

    private void drop(Open o) {
        try {
            if (o.out != null) o.out.close();
        } catch (IOException ignored) {
            // the half-written file is removed below
        }
        if (o.uri != null) resolver.delete(o.uri, null, null);
    }
}
