package com.bismarkkoima.liquideq;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One complete setting for the system-wide effect, as sent by src/native.ts. */
final class Sound {
    final boolean on;
    final float[] edges;
    final float[] gains;
    /** Like gains, without the bass boost, for phones that have a separate bass effect. */
    final float[] tone;
    final float left;
    final float right;
    final short virtualizer;
    final short bass; // 0 to 1000
    final int loudness; // millibels
    final String label;

    private Sound(JSONObject o) throws JSONException {
        on = o.getBoolean("on");
        edges = floats(o.getJSONArray("edges"));
        gains = floats(o.getJSONArray("gains"));
        // Version 1.0 did not save these three.
        tone = o.has("tone") ? floats(o.getJSONArray("tone")) : gains;
        bass = (short) Math.max(0, Math.min(1000, o.optInt("bass")));
        loudness = Math.max(0, o.optInt("loudness"));
        if (edges.length == 0 || edges.length != gains.length || edges.length != tone.length) throw new JSONException("bands");
        left = (float) o.getDouble("left");
        right = (float) o.getDouble("right");
        virtualizer = (short) Math.max(0, Math.min(1000, o.getInt("virtualizer")));
        label = o.getString("label");
    }

    /** Null when the text is missing or damaged. */
    static Sound parse(String json) {
        if (json == null) return null;
        try {
            return new Sound(new JSONObject(json));
        } catch (JSONException e) {
            return null;
        }
    }

    float gainAt(float hz) {
        return gains[bandOf(hz)];
    }

    float toneAt(float hz) {
        return tone[bandOf(hz)];
    }

    private int bandOf(float hz) {
        int i = 0;
        while (i < edges.length - 1 && edges[i] < hz) i++;
        return i;
    }

    /** Nearly silent on every band: used to make the test pulse impossible to miss. */
    static Sound muffled() {
        JSONArray edges = new JSONArray();
        JSONArray low = new JSONArray();
        for (int i = 1; i <= 31; i++) {
            edges.put(Math.round(20 * Math.pow(1000, i / 31.0)));
            low.put(-15);
        }
        try {
            return new Sound(new JSONObject().put("on", true).put("edges", edges).put("gains", low)
                    .put("left", -12).put("right", -12).put("virtualizer", 0).put("label", ""));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    private static float[] floats(JSONArray a) throws JSONException {
        float[] f = new float[a.length()];
        for (int i = 0; i < f.length; i++) f[i] = (float) a.getDouble(i);
        return f;
    }
}
