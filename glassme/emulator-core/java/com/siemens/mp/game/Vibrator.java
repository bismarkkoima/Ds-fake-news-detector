package com.siemens.mp.game;

public class Vibrator {
    public static void startVibrator() { javax.microedition.lcdui.Host.vibra(1000); }
    public static void stopVibrator() { javax.microedition.lcdui.Host.vibra(0); }
    public static void triggerVibrator(int ms) { javax.microedition.lcdui.Host.vibra(ms); }
}
