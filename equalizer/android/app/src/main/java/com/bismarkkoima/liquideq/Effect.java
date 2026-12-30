package com.bismarkkoima.liquideq;

import android.media.audiofx.AudioEffect;
import android.media.audiofx.BassBoost;
import android.media.audiofx.DynamicsProcessing;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.audiofx.Virtualizer;

/** The equalizer attached to one audio session. Session 0 is everything the phone plays. */
abstract class Effect {
    // Above the 0 most equalizer apps use, so this app wins when two are installed.
    static final int PRIORITY = 1000;

    /** Throws RuntimeException when the phone refuses the effect. */
    static Effect create(boolean precise, int session, Sound s) {
        return precise ? new Precise(session, s) : new Classic(session);
    }

    abstract void apply(Sound s, boolean enabled);

    /** False when another app holds the equalizer. */
    abstract boolean inControl();

    abstract void release();

    static void widen(Virtualizer v, Sound s, boolean enabled) {
        if (v == null) return;
        try {
            if (v.getStrengthSupported()) v.setStrength(s.virtualizer);
            v.setEnabled(enabled && s.virtualizer > 0);
        } catch (RuntimeException ignored) {
            // Another app took the virtualizer over; the equalizer still works.
        }
    }

    private static Virtualizer virtualizer(int session) {
        try {
            return new Virtualizer(PRIORITY, session);
        } catch (RuntimeException e) {
            return null; // Many phones have none.
        }
    }

    private static void free(AudioEffect e) {
        if (e != null) e.release();
    }

    /** Android's original effects, usually five bands. Phone makers support these most widely. */
    private static final class Classic extends Effect {
        private final Equalizer eq;
        private final Virtualizer wide;
        private BassBoost bass;
        private LoudnessEnhancer loud;

        Classic(int session) {
            eq = new Equalizer(PRIORITY, session);
            wide = virtualizer(session);
            try {
                bass = new BassBoost(PRIORITY, session);
            } catch (RuntimeException ignored) {
                // Bass then comes from the equalizer bands alone.
            }
            try {
                loud = new LoudnessEnhancer(session);
            } catch (RuntimeException ignored) {
                // Optional.
            }
        }

        @Override
        void apply(Sound s, boolean enabled) {
            if (enabled) {
                short[] range = eq.getBandLevelRange();
                for (short b = 0; b < eq.getNumberOfBands(); b++) {
                    float hz = eq.getCenterFreq(b) / 1000f;
                    float db = bass == null ? s.gainAt(hz) : s.toneAt(hz);
                    eq.setBandLevel(b, (short) Math.max(range[0], Math.min(range[1], Math.round(db * 100))));
                }
            }
            eq.setEnabled(enabled);
            widen(wide, s, enabled);
            try {
                if (bass != null) {
                    if (bass.getStrengthSupported()) bass.setStrength(s.bass);
                    bass.setEnabled(enabled && s.bass > 0);
                }
                if (loud != null) {
                    loud.setTargetGain(s.loudness);
                    loud.setEnabled(enabled && s.loudness > 0);
                }
            } catch (RuntimeException ignored) {
                // Held by another app; the equalizer still works.
            }
        }

        @Override
        boolean inControl() {
            return eq.hasControl();
        }

        @Override
        void release() {
            free(eq);
            free(wide);
            free(bass);
            free(loud);
        }
    }

    /** The full 31-band curve with preamp, balance and limiter. Better, but some phones ignore it. */
    private static final class Precise extends Effect {
        private final DynamicsProcessing eq;
        private final Virtualizer wide;

        Precise(int session, Sound s) {
            DynamicsProcessing.Config config = new DynamicsProcessing.Config.Builder(
                    DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION, 2,
                    true, s.gains.length, false, 0, false, 0, true)
                    .setPreferredFrameDuration(10f)
                    .build();
            eq = new DynamicsProcessing(PRIORITY, session, config);
            wide = virtualizer(session);
            eq.setLimiterAllChannelsTo(new DynamicsProcessing.Limiter(true, true, 0, 2f, 180f, 12f, -1.5f, 0f));
        }

        @Override
        void apply(Sound s, boolean enabled) {
            if (enabled) {
                for (int i = 0; i < s.gains.length; i++) {
                    eq.setPreEqBandAllChannelsTo(i, new DynamicsProcessing.EqBand(true, s.edges[i], s.gains[i]));
                }
                eq.setInputGainbyChannel(0, s.left);
                eq.setInputGainbyChannel(1, s.right);
            }
            eq.setEnabled(enabled);
            widen(wide, s, enabled);
        }

        @Override
        boolean inControl() {
            return eq.hasControl();
        }

        @Override
        void release() {
            free(eq);
            free(wide);
        }
    }
}
