package javax.microedition.lcdui;

public class AlertType {
    public static final AlertType INFO = new AlertType(76), WARNING = new AlertType(64), ERROR = new AlertType(52), ALARM = new AlertType(88), CONFIRMATION = new AlertType(72);
    private final int note;
    protected AlertType() { this(70); }
    private AlertType(int n) { note = n; }
    public boolean playSound(Display d) {
        try { javax.microedition.media.Manager.playTone(note, 150, 60); return true; } catch (javax.microedition.media.MediaException e) { return false; }
    }
}
