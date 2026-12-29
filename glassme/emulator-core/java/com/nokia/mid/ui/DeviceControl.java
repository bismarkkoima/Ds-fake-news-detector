package com.nokia.mid.ui;

public class DeviceControl {
    public static void setLights(int n, int level) { }
    public static void flashLights(long ms) { }
    public static void startVibra(int freq, long ms) { javax.microedition.lcdui.Host.vibra((int) ms); }
    public static void stopVibra() { javax.microedition.lcdui.Host.vibra(0); }
}
