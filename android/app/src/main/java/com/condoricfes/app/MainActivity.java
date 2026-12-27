package com.condoricfes.app;

import android.net.Uri;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Opens the site. Every address says it comes from here, so Planes sells with Google Play and not with Wompi. */
public class MainActivity extends LauncherActivity {
    @Override
    protected Uri getLaunchingUrl() {
        Uri url = super.getLaunchingUrl();
        if (!"condoricfes.com".equals(url.getHost()) || url.getQueryParameter("fuente") != null) return url;
        return url.buildUpon().appendQueryParameter("fuente", "play").build();
    }
}
