package com.bismarkkoima.liquideq;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.media.audiofx.AudioEffect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.widget.FrameLayout;

import java.util.ArrayList;
import java.util.List;

public final class MainActivity extends Activity {
    private static final int PICK = 7;
    private ValueCallback<Uri[]> picking;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setOnApplyWindowInsetsListener(MainActivity::pad);
        setContentView(root);
        PlayerHost.attach(this, root);
        fromPlayer(getIntent());
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        fromPlayer(intent);
    }

    private void fromPlayer(Intent i) {
        if (i != null) EqService.playerOpenedUs(this, i.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, 0));
    }

    private static WindowInsets pad(View v, WindowInsets w) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = w.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsets.CONSUMED;
        }
        return v.onApplyWindowInsets(w);
    }

    @Override
    protected void onDestroy() {
        if (picking != null) picking.onReceiveValue(null);
        PlayerHost.detach(this);
        super.onDestroy();
    }

    void pickSongs(ValueCallback<Uri[]> done) {
        if (picking != null) picking.onReceiveValue(null);
        picking = done;
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("audio/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try {
            startActivityForResult(i, PICK);
        } catch (android.content.ActivityNotFoundException e) {
            picking = null;
            done.onReceiveValue(null);
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PICK || picking == null) return;
        List<Uri> uris = new ArrayList<>();
        if (result == RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
            else if (data.getData() != null) uris.add(data.getData());
        }
        for (Uri u : uris) {
            try {
                // Otherwise the right to read the song ends when this screen closes, mid-play.
                getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException ignored) {
                // This file source does not offer lasting access.
            }
        }
        picking.onReceiveValue(uris.isEmpty() ? null : uris.toArray(new Uri[0]));
        picking = null;
    }
}
