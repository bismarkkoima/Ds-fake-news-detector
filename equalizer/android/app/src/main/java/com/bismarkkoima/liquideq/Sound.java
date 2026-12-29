package com.bismarkkoima.liquideq;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** One complete setting for the system-wide effect, as sent by src/native.ts. */
final class Sound {
    final boolean on;
    final float[] edges;
    final float[] gains;
    final float left;
    final float right;
    final short virtualizer;
    final String label;

    private Sound(JSONObject o) throws JSONException {
        on = o.getBoolean("on");
        edges = floats(o.getJSONArray("edges"));
        gains = floats(o.getJSONArray("gains"));
        if (edges.length == 0 || edges.length != gains.length) throw new JSONException("bands");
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

    private static float[] floats(JSONArray a) throws JSONException {
        float[] f = new float[a.length()];
        for (int i = 0; i < f.length; i++) f[i] = (float) a.getDouble(i);
        return f;
    }
}
