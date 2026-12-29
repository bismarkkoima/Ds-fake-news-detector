package com.bismarkkoima.liquideq;

import android.media.audiofx.DynamicsProcessing;
import android.media.audiofx.Virtualizer;

/** The equalizer attached to one audio session. Session 0 is everything the phone plays. */
final class Effect {
    private static final int PRIORITY = 1000;
    private final DynamicsProcessing eq;
    private Virtualizer wide;

    /** Throws RuntimeException when the phone refuses the effect. */
    Effect(int session, Sound s) {
        DynamicsProcessing.Config config = new DynamicsProcessing.Config.Builder(
                DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION, 2,
                true, s.gains.length, false, 0, false, 0, true)
                .setPreferredFrameDuration(10f)
                .build();
        eq = new DynamicsProcessing(PRIORITY, session, config);
        try {
            wide = new Virtualizer(PRIORITY, session);
        } catch (RuntimeException e) {
            wide = null; // Many phones have no virtualizer. The equalizer works without it.
        }
        eq.setLimiterAllChannelsTo(new DynamicsProcessing.Limiter(true, true, 0, 2f, 180f, 12f, -1.5f, 0f));
    }

    void apply(Sound s, boolean enabled) {
        if (enabled) {
            for (int i = 0; i < s.gains.length; i++) {
                eq.setPreEqBandAllChannelsTo(i, new DynamicsProcessing.EqBand(true, s.edges[i], s.gains[i]));
            }
            eq.setInputGainbyChannel(0, s.left);
            eq.setInputGainbyChannel(1, s.right);
        }
        eq.setEnabled(enabled);
        if (wide == null) return;
        try {
            if (wide.getStrengthSupported()) wide.setStrength(s.virtualizer);
            wide.setEnabled(enabled && s.virtualizer > 0);
        } catch (RuntimeException ignored) {
            // Another app took the virtualizer over; leave it to that app.
        }
    }

    void release() {
        eq.release();
        if (wide != null) wide.release();
    }
}
