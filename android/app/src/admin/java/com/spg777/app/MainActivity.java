package com.spg777.app;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    private static final String GITHUB_PAGES_ADMIN_URL = "https://sazidofficial15-eng.github.io/SPG777-/admin.html";
    private boolean launchedOnce = false;
    private TextView statusView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        setTheme(R.style.AppTheme_NoActionBar);
        super.onCreate(savedInstanceState);
        buildMinimalSplashUi();
        resolveAndOpenAdmin();
    }

    private void buildMinimalSplashUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setGravity(Gravity.CENTER);
        root.setBackgroundColor(Color.parseColor("#07090D"));
        int pad = (int) (32 * getResources().getDisplayMetrics().density);
        root.setPadding(pad, pad, pad, pad);

        TextView title = new TextView(this);
        title.setText("SPG777");
        title.setTextColor(Color.parseColor("#E6C687"));
        title.setTextSize(42f);
        title.setGravity(Gravity.CENTER);
        root.addView(title);

        statusView = new TextView(this);
        statusView.setText("অ্যাডমিন ড্যাশবোর্ড খোলা হচ্ছে...");
        statusView.setTextColor(Color.parseColor("#CBD5E1"));
        statusView.setTextSize(14f);
        statusView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        subLp.topMargin = (int) (10 * getResources().getDisplayMetrics().density);
        statusView.setLayoutParams(subLp);
        root.addView(statusView);

        setContentView(root);
    }

    private void resolveAndOpenAdmin() {
        new Handler(Looper.getMainLooper()).post(new Runnable() {
            @Override
            public void run() {
                if (!launchedOnce && !isFinishing()) {
                    launchedOnce = true;
                    if (openCustomTab(GITHUB_PAGES_ADMIN_URL)) {
                        finish();
                        overridePendingTransition(0, 0);
                    }
                }
            }
        });
    }

    private boolean openCustomTab(String url) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        Bundle extras = new Bundle();
        extras.putBinder("android.support.customtabs.extra.SESSION", null);
        intent.putExtras(extras);
        intent.putExtra("android.support.customtabs.extra.TOOLBAR_COLOR", Color.parseColor("#090B0F"));
        intent.putExtra("android.support.customtabs.extra.TITLE_VISIBILITY", 1);

        try {
            intent.setPackage("com.android.chrome");
            startActivity(intent);
            return true;
        } catch (Exception e) {
            intent.setPackage(null);
            try {
                startActivity(intent);
                return true;
            } catch (Exception ignored) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    return true;
                } catch (Exception ex) {
                    if (statusView != null) {
                        statusView.setText("ব্রাউজার পাওয়া যায়নি।");
                    }
                    Toast.makeText(
                        this,
                        "ব্রাউজার পাওয়া যায়নি: " + url,
                        Toast.LENGTH_LONG
                    ).show();
                    return false;
                }
            }
        }
    }
}

