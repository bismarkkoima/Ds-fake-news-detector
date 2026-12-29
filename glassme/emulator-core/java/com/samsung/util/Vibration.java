package com.samsung.util;

public class Vibration {
    public static boolean isSupported() { return true; }
    public static void start(int seconds, int strength) { javax.microedition.lcdui.Host.vibra(seconds * 1000); }
    public static void stop() { javax.microedition.lcdui.Host.vibra(0); }
}
