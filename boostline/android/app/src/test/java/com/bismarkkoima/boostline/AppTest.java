package com.bismarkkoima.boostline;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.robolectric.Shadows.shadowOf;

import android.util.Base64;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {29, 34})
public class AppTest {
    private static final byte[] A = {1, 2, 3}, B = {-1, 0, 99, 7};

    @Test
    public void opensTheOfflinePage() throws IOException {
        MainActivity a = Robolectric.buildActivity(MainActivity.class).setup().get();
        assertEquals("file:///android_asset/index.html", shadowOf(a.web).getLastLoadedUrl());
        assertTrue(a.web.getSettings().getDomStorageEnabled());
        assertTrue(a.getAssets().open("index.html").available() > 500_000);
    }

    @Test
    public void writesAFileInPieces() {
        ByteArrayOutputStream got = new ByteArrayOutputStream();
        FileSaver s = saver(got);
        String id = s.begin("car.glb", "model/gltf-binary");
        assertFalse(id.isEmpty());
        assertTrue(s.write(id, Base64.encodeToString(A, Base64.NO_WRAP)));
        assertTrue(s.write(id, Base64.encodeToString(B, Base64.NO_WRAP)));
        assertEquals("Downloads/Boostline/car.glb", s.finish(id));
        assertArrayEquals(new byte[]{1, 2, 3, -1, 0, 99, 7}, got.toByteArray());
        assertEquals("", s.finish(id));
    }

    @Test
    public void putsPicturesInTheGallery() {
        for (String[] k : new String[][]{{"png", "image/png"}, {"jpg", "image/jpeg"}, {"heic", "image/heic"}}) {
            ByteArrayOutputStream got = new ByteArrayOutputStream();
            FileSaver s = saver(got);
            String id = s.begin("Lexus-LX-2025." + k[0], k[1]);
            assertFalse(id.isEmpty());
            assertTrue(s.write(id, Base64.encodeToString(A, Base64.NO_WRAP)));
            assertEquals("Pictures/Boostline/Lexus-LX-2025." + k[0], s.finish(id));
            assertArrayEquals(A, got.toByteArray());
        }
    }

    @Test
    @Config(sdk = 29)
    public void keepsPicturesTheGalleryRefuses() {
        ByteArrayOutputStream got = new ByteArrayOutputStream();
        FileSaver s = saver(got);
        String id = s.begin("car.odd", "image/odd");
        assertFalse(id.isEmpty());
        assertTrue(s.write(id, Base64.encodeToString(A, Base64.NO_WRAP)));
        assertEquals("Downloads/Boostline/car.odd", s.finish(id));
        assertArrayEquals(A, got.toByteArray());
    }

    @Test
    public void reportsAFullDisk() {
        FileSaver s = saver(new OutputStream() {
            @Override
            public void write(int b) throws IOException {
                throw new IOException("full");
            }
        });
        String id = s.begin("car.stl", "model/stl");
        assertFalse("the file opens before the disk fills", id.isEmpty());
        assertFalse(s.write(id, Base64.encodeToString(A, Base64.NO_WRAP)));
        assertEquals("", s.finish(id));
    }

    @Test
    public void namesCannotEscapeTheFolder() {
        assertEquals("-..-etc-x.glb", FileSaver.safeName("../../etc/x.glb"));
        assertEquals("boostline", FileSaver.safeName("..."));
    }

    private static FileSaver saver(OutputStream out) {
        // real phones know these types; the simulator does not
        shadowOf(android.webkit.MimeTypeMap.getSingleton()).addExtensionMimeTypeMapping("bin", "application/octet-stream");
        shadowOf(android.webkit.MimeTypeMap.getSingleton()).addExtensionMimeTypeMapping("heic", "image/heic");
        android.content.ContentResolver r = RuntimeEnvironment.getApplication().getContentResolver();
        for (int i = 1; i < 9; i++)
            for (String s : new String[]{"downloads", "images/media"}) shadowOf(r).registerOutputStream(android.net.Uri.parse("content://media/external/" + s + "/" + i), out);
        return new FileSaver(r);
    }
}
