package com.siemens.mp.game;

public class Sound {
    public static void playTone(int freq, int ms) { if (freq > 0 && ms > 0) new com.nokia.mid.sound.Sound(freq, (long) ms).play(1); }
}
