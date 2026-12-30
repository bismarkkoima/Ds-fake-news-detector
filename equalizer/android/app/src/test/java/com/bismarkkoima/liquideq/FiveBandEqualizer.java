package com.bismarkkoima.liquideq;

import android.media.audiofx.Equalizer;

import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowAudioEffect;

/** Robolectric cannot construct an Equalizer. This stands in for a typical phone's five-band one. */
@Implements(Equalizer.class)
public class FiveBandEqualizer extends ShadowAudioEffect {
    private static final int[] CENTERS = {60000, 230000, 910000, 3600000, 14000000};
    static final short[] LEVELS = new short[5];

    @Implementation
    protected void __constructor__(int priority, int session) {}

    @Implementation
    protected short getNumberOfBands() {
        return 5;
    }

    @Implementation
    protected short[] getBandLevelRange() {
        return new short[]{-1500, 1500};
    }

    @Implementation
    protected int getCenterFreq(short band) {
        return CENTERS[band];
    }

    @Implementation
    protected void setBandLevel(short band, short level) {
        LEVELS[band] = level;
    }

    @Implementation
    protected int setEnabled(boolean enabled) {
        return 0;
    }

    @Implementation
    protected void release() {}
}
