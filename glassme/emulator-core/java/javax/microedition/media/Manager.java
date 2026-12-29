package javax.microedition.media;

import java.io.*;

public final class Manager {
    public static final String TONE_DEVICE_LOCATOR = "device://tone", MIDI_DEVICE_LOCATOR = "device://midi";
    private static final String[] TYPES = { "audio/midi", "audio/mid", "audio/x-midi", "audio/sp-midi", "audio/x-wav", "audio/wav", "audio/x-tone-seq", "audio/mpeg", "audio/mp3" };
    private Manager() { }
    public static Player createPlayer(InputStream in, String type) throws IOException, MediaException {
        if (in == null) throw new IllegalArgumentException("No media stream");
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[1024];
        for (int n; (n = in.read(b, 0, b.length)) > 0; ) o.write(b, 0, n);
        return new PlayerImpl(o.toByteArray(), type == null ? "" : type);
    }
    public static Player createPlayer(String loc) throws IOException, MediaException {
        if (loc == null) throw new IllegalArgumentException();
        if (loc.equals(TONE_DEVICE_LOCATOR)) return new PlayerImpl(new byte[0], "audio/x-tone-seq");
        if (loc.startsWith("resource:")) {
            InputStream in = loc.getClass().getResourceAsStream(loc.substring(9));
            if (in != null) return createPlayer(in, loc.endsWith(".mid") ? "audio/midi" : "");
        }
        throw new MediaException("Unsupported locator: " + loc);
    }
    public static String[] getSupportedContentTypes(String p) { return TYPES; }
    public static String[] getSupportedProtocols(String t) { return new String[] { "device", "resource" }; }
    public static TimeBase getSystemTimeBase() { return new PlayerImpl(new byte[0], "audio/x-tone-seq"); }
    public static void playTone(int note, int ms, int vol) throws MediaException {
        if (note < 0 || note > 127 || ms <= 0) throw new IllegalArgumentException();
        PlayerImpl.tone(note, ms, vol);
    }
}
