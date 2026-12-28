package app.sfoglia.rss;

import androidx.appcompat.app.AppCompatActivity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Switch;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Native per-widget configuration screen for FeedMiao Android widgets.
 * Saves settings independently for each installed appWidgetId.
 */
public class FeedWidgetConfigActivity extends AppCompatActivity {
    private int appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private FeedWidgetStore.WidgetConfig config;
    private List<String> availableSources = new ArrayList<>();
    private List<String> orderedQuickActions = new ArrayList<>();
    private Set<String> enabledQuickActions = new LinkedHashSet<>();

    private boolean isDarkMode;
    private int colorBg;
    private int colorSurface;
    private int colorBorder;
    private int colorTitle;
    private int colorMuted;
    private int colorAccent;
    private int colorAccentText;

    private LinearLayout quickActionsContainer;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);

        Intent intent = getIntent();
        if (intent != null) {
            appWidgetId = intent.getIntExtra(
                AppWidgetManager.EXTRA_APPWIDGET_ID,
                AppWidgetManager.INVALID_APPWIDGET_ID
            );
        }
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }

        config = FeedWidgetStore.loadWidgetConfig(this, appWidgetId);

        // Collect available RSS sources from synced feeds & cached articles
        Set<String> sourceSet = new LinkedHashSet<>();
        for (FeedWidgetStore.FeedItem f : FeedWidgetStore.loadFeeds(this)) {
            if (f.name != null && !f.name.trim().isEmpty()) {
                sourceSet.add(f.name.trim());
            }
        }
        for (FeedWidgetStore.ArticleItem a : FeedWidgetStore.loadArticles(this)) {
            if (a.sourceName != null && !a.sourceName.trim().isEmpty()) {
                sourceSet.add(a.sourceName.trim());
            }
        }
        availableSources = new ArrayList<>(sourceSet);

        // Build complete quick action ordering: enabled actions first (in saved order), then disabled actions
        orderedQuickActions = new ArrayList<>();
        enabledQuickActions = new LinkedHashSet<>();
        for (String id : config.quickActions) {
            if (FeedWidgetStore.ALL_QUICK_ACTIONS.contains(id) && enabledQuickActions.add(id)) {
                orderedQuickActions.add(id);
            }
        }
        for (String id : FeedWidgetStore.ALL_QUICK_ACTIONS) {
            if (!orderedQuickActions.contains(id)) {
                orderedQuickActions.add(id);
            }
        }

        resolveActivityTheme();
        setContentView(buildContentView());
    }

    private void resolveActivityTheme() {
        String effectiveTheme = FeedWidgetProvider.resolveEffectiveTheme(this, config);
        isDarkMode = !"light".equals(effectiveTheme);
        if ("amoled".equals(effectiveTheme)) {
            colorBg = Color.parseColor("#000000");
            colorSurface = Color.parseColor("#0B0B0E");
            colorBorder = Color.parseColor("#1F1F26");
            colorTitle = Color.parseColor("#F6F5F9");
            colorMuted = Color.parseColor("#A69DB8");
            colorAccent = Color.parseColor("#D2B2F8");
            colorAccentText = Color.parseColor("#120D18");
        } else if (isDarkMode) {
            colorBg = Color.parseColor("#120D18");
            colorSurface = Color.parseColor("#1F1926");
            colorBorder = Color.parseColor("#2E2538");
            colorTitle = Color.parseColor("#F6F5F9");
            colorMuted = Color.parseColor("#B8AFC8");
            colorAccent = Color.parseColor("#D2B2F8");
            colorAccentText = Color.parseColor("#120D18");
        } else {
            colorBg = Color.parseColor("#F6F5F9");
            colorSurface = Color.parseColor("#FFFFFF");
            colorBorder = Color.parseColor("#E5DCF4");
            colorTitle = Color.parseColor("#15101F");
            colorMuted = Color.parseColor("#5C556B");
            colorAccent = Color.parseColor("#4B1F96");
            colorAccentText = Color.parseColor("#FFFFFF");
        }

        if (FeedWidgetStore.hasPersonalPalette(this)) {
            if (!"amoled".equals(effectiveTheme)) {
                colorBg = FeedWidgetStore.paletteColor(this, effectiveTheme, "background", colorBg);
                colorSurface = FeedWidgetStore.paletteColor(this, effectiveTheme, "surface", colorSurface);
            }
            colorBorder = FeedWidgetStore.paletteColor(this, effectiveTheme, "soft", colorBorder);
            colorTitle = FeedWidgetStore.paletteColor(this, effectiveTheme, "text", colorTitle);
            colorMuted = FeedWidgetStore.paletteMutedColor(this, effectiveTheme, colorMuted);
            colorAccent = FeedWidgetStore.paletteColor(this, effectiveTheme, "primary", colorAccent);
            colorAccentText = FeedWidgetStore.readableInk(colorAccent);
        }
    }

    private View buildContentView() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(colorBg);

        // Top 6-color editorial bar
        LinearLayout ribbon = new LinearLayout(this);
        ribbon.setOrientation(LinearLayout.HORIZONTAL);
        ribbon.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        String[] ribbonColors = new String[] {"#7B42F6", "#C788F5", "#EF79A6", "#F79C5B", "#F2CE5B", "#5AD17A"};
        String[] ribbonRoles = new String[] {"background", "surface", "text", "primary", "accent", "soft"};
        String effectiveTheme = FeedWidgetProvider.resolveEffectiveTheme(this, config);
        boolean personalRibbon = FeedWidgetStore.hasPersonalRibbon(this);
        for (int i = 0; i < ribbonColors.length; i++) {
            View seg = new View(this);
            int fallbackColor = Color.parseColor(ribbonColors[i]);
            int segColor = personalRibbon
                ? FeedWidgetStore.paletteColor(this, effectiveTheme, ribbonRoles[i], fallbackColor)
                : fallbackColor;
            seg.setBackgroundColor(segColor);
            seg.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));
            ribbon.addView(seg);
        }
        root.addView(ribbon);

        // Header bar
        LinearLayout header = new LinearLayout(this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(dp(16), dp(14), dp(16), dp(10));

        TextView titleView = new TextView(this);
        titleView.setText(getString(R.string.widget_config_title));
        titleView.setTextColor(colorTitle);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20f);
        titleView.setTypeface(Typeface.DEFAULT_BOLD);
        titleView.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        header.addView(titleView);

        Button saveTopBtn = createPrimaryButton("Salva");
        saveTopBtn.setOnClickListener(v -> saveAndFinish());
        header.addView(saveTopBtn);
        root.addView(header);

        // Scrollable form body
        ScrollView scrollView = new ScrollView(this);
        scrollView.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setPadding(dp(16), dp(4), dp(16), dp(28));

        // 1. ASPETTO E LAYOUT
        content.addView(createSectionLabel("ASPETTO E LAYOUT"));
        LinearLayout stylePanel = createPanel();
        stylePanel.addView(createChoiceRow(
            "Layout",
            new String[] {"auto", "2x2", "4x2", "4x4"},
            new String[] {"Auto", "2×2", "4×2", "4×4"},
            config.layout,
            val -> config.layout = val
        ));
        stylePanel.addView(createDivider());
        stylePanel.addView(createChoiceRow(
            "Tema",
            new String[] {"auto", "light", "dark", "amoled"},
            new String[] {"Auto", "Chiaro", "Scuro", "AMOLED"},
            config.theme,
            val -> config.theme = val
        ));
        stylePanel.addView(createDivider());
        stylePanel.addView(createChoiceRow(
            "Dimensione testo",
            new String[] {"sm", "md", "lg", "xl"},
            new String[] {"Piccola", "Media", "Grande", "XL"},
            config.textSize,
            val -> config.textSize = val
        ));
        stylePanel.addView(createDivider());
        stylePanel.addView(createOpacityRow());
        content.addView(stylePanel);

        // 2. CONTENUTI E FILTRI
        content.addView(createSectionLabel("CONTENUTI E FILTRI"));
        LinearLayout contentPanel = createPanel();
        contentPanel.addView(createChoiceRow(
            "Numero articoli",
            new String[] {"5", "10", "20", "50"},
            new String[] {"5", "10", "20", "Tutti"},
            String.valueOf(config.maxArticles),
            val -> {
                try {
                    config.maxArticles = Integer.parseInt(val);
                } catch (Exception ignored) {
                    config.maxArticles = 10;
                }
            }
        ));
        contentPanel.addView(createDivider());
        contentPanel.addView(createSwitchRow(
            "Solo notizie non lette",
            config.unreadOnly,
            checked -> config.unreadOnly = checked
        ));
        contentPanel.addView(createDivider());
        contentPanel.addView(createSwitchRow(
            "Miniature laterali",
            config.showThumbnails,
            checked -> config.showThumbnails = checked
        ));
        content.addView(contentPanel);

        // 3. FONTI
        if (!availableSources.isEmpty()) {
            content.addView(createSectionLabel("FONTI (VUOTO = TUTTE)"));
            LinearLayout sourcesPanel = createPanel();
            for (int i = 0; i < availableSources.size(); i++) {
                final String sourceName = availableSources.get(i);
                if (i > 0) sourcesPanel.addView(createDivider());
                CheckBox cb = new CheckBox(this);
                cb.setText(sourceName);
                cb.setTextColor(colorTitle);
                cb.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
                cb.setChecked(config.selectedSources.contains(sourceName));
                cb.setPadding(dp(8), dp(10), dp(12), dp(10));
                cb.setOnCheckedChangeListener((buttonView, isChecked) -> {
                    if (isChecked) {
                        if (!config.selectedSources.contains(sourceName)) {
                            config.selectedSources.add(sourceName);
                        }
                    } else {
                        config.selectedSources.remove(sourceName);
                    }
                });
                sourcesPanel.addView(cb);
            }
            content.addView(sourcesPanel);
        }

        // 4. BARRA AZIONI RAPIDE
        content.addView(createSectionLabel("BARRA AZIONI RAPIDE"));
        LinearLayout qaPanel = createPanel();
        qaPanel.addView(createSwitchRow(
            "Mostra barra azioni rapide",
            config.showQuickActions,
            checked -> config.showQuickActions = checked
        ));
        qaPanel.addView(createDivider());

        quickActionsContainer = new LinearLayout(this);
        quickActionsContainer.setOrientation(LinearLayout.VERTICAL);
        rebuildQuickActionsList();
        qaPanel.addView(quickActionsContainer);
        content.addView(qaPanel);

        // Footer Save CTA
        LinearLayout footerWrap = new LinearLayout(this);
        footerWrap.setPadding(0, dp(18), 0, dp(8));
        Button saveBottomBtn = createPrimaryButton("Applica a questo widget");
        saveBottomBtn.setLayoutParams(new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(48)));
        saveBottomBtn.setOnClickListener(v -> saveAndFinish());
        footerWrap.addView(saveBottomBtn);
        content.addView(footerWrap);

        scrollView.addView(content);
        root.addView(scrollView);
        return root;
    }

    private void rebuildQuickActionsList() {
        if (quickActionsContainer == null) return;
        quickActionsContainer.removeAllViews();

        for (int i = 0; i < orderedQuickActions.size(); i++) {
            final int index = i;
            final String actionId = orderedQuickActions.get(i);
            if (i > 0) {
                quickActionsContainer.addView(createDivider());
            }

            LinearLayout row = new LinearLayout(this);
            row.setOrientation(LinearLayout.HORIZONTAL);
            row.setGravity(Gravity.CENTER_VERTICAL);
            row.setPadding(dp(8), dp(6), dp(10), dp(6));

            CheckBox cb = new CheckBox(this);
            cb.setText(getQuickActionLabel(actionId));
            cb.setTextColor(colorTitle);
            cb.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
            cb.setChecked(enabledQuickActions.contains(actionId));
            cb.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
            cb.setOnCheckedChangeListener((buttonView, isChecked) -> {
                if (isChecked) {
                    enabledQuickActions.add(actionId);
                } else {
                    enabledQuickActions.remove(actionId);
                }
            });
            row.addView(cb);

            Button upBtn = createMiniOrderButton("▲", index > 0);
            upBtn.setOnClickListener(v -> {
                if (index > 0) {
                    String moved = orderedQuickActions.remove(index);
                    orderedQuickActions.add(index - 1, moved);
                    rebuildQuickActionsList();
                }
            });
            row.addView(upBtn);

            Button downBtn = createMiniOrderButton("▼", index < orderedQuickActions.size() - 1);
            LinearLayout.LayoutParams downLp = new LinearLayout.LayoutParams(dp(36), dp(36));
            downLp.setMarginStart(dp(6));
            downBtn.setLayoutParams(downLp);
            downBtn.setOnClickListener(v -> {
                if (index < orderedQuickActions.size() - 1) {
                    String moved = orderedQuickActions.remove(index);
                    orderedQuickActions.add(index + 1, moved);
                    rebuildQuickActionsList();
                }
            });
            row.addView(downBtn);

            quickActionsContainer.addView(row);
        }
    }

    private View createOpacityRow() {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(14), dp(12), dp(14), dp(12));

        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);

        TextView label = new TextView(this);
        label.setText("Opacità sfondo");
        label.setTextColor(colorTitle);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        label.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        top.addView(label);

        final TextView valueLabel = new TextView(this);
        valueLabel.setText(config.opacity + "%");
        valueLabel.setTextColor(colorMuted);
        valueLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        top.addView(valueLabel);
        wrap.addView(top);

        SeekBar seekBar = new SeekBar(this);
        seekBar.setMax(60); // 40..100
        seekBar.setProgress(Math.max(0, Math.min(60, config.opacity - 40)));
        seekBar.setPadding(0, dp(8), 0, dp(2));
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                int snapped = 40 + (Math.round(progress / 5f) * 5);
                config.opacity = Math.max(40, Math.min(100, snapped));
                valueLabel.setText(config.opacity + "%");
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {}

            @Override
            public void onStopTrackingTouch(SeekBar bar) {}
        });
        wrap.addView(seekBar);
        return wrap;
    }

    private interface StringConsumer {
        void accept(String value);
    }

    private interface BooleanConsumer {
        void accept(boolean value);
    }

    private View createChoiceRow(
        String labelText,
        final String[] values,
        String[] labels,
        String initialValue,
        final StringConsumer onSelect
    ) {
        LinearLayout wrap = new LinearLayout(this);
        wrap.setOrientation(LinearLayout.VERTICAL);
        wrap.setPadding(dp(14), dp(12), dp(14), dp(12));

        TextView label = new TextView(this);
        label.setText(labelText);
        label.setTextColor(colorTitle);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        wrap.addView(label);

        LinearLayout bar = new LinearLayout(this);
        bar.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams barLp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        barLp.topMargin = dp(8);
        bar.setLayoutParams(barLp);

        final List<Button> buttons = new ArrayList<>();
        final String[] current = new String[] { initialValue };

        for (int i = 0; i < values.length; i++) {
            final String val = values[i];
            Button btn = new Button(this);
            btn.setAllCaps(false);
            btn.setText(labels[i]);
            btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f);
            btn.setPadding(dp(4), dp(6), dp(4), dp(6));
            btn.setMinHeight(dp(40));
            btn.setMinimumHeight(dp(40));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(40), 1f);
            if (i > 0) lp.setMarginStart(dp(6));
            btn.setLayoutParams(lp);
            styleChoiceButton(btn, val.equals(current[0]));

            btn.setOnClickListener(v -> {
                current[0] = val;
                onSelect.accept(val);
                for (int j = 0; j < buttons.size(); j++) {
                    styleChoiceButton(buttons.get(j), values[j].equals(val));
                }
            });
            buttons.add(btn);
            bar.addView(btn);
        }

        wrap.addView(bar);
        return wrap;
    }

    private void styleChoiceButton(Button btn, boolean active) {
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(10));
        if (active) {
            bg.setColor(colorAccent);
            btn.setTextColor(colorAccentText);
            btn.setTypeface(Typeface.DEFAULT_BOLD);
        } else {
            bg.setColor(colorBg);
            bg.setStroke(dp(1), colorBorder);
            btn.setTextColor(colorMuted);
            btn.setTypeface(Typeface.DEFAULT);
        }
        btn.setBackground(bg);
    }

    private View createSwitchRow(String labelText, boolean initial, final BooleanConsumer onToggle) {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(dp(14), dp(10), dp(14), dp(10));
        row.setMinimumHeight(dp(48));

        TextView label = new TextView(this);
        label.setText(labelText);
        label.setTextColor(colorTitle);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14.5f);
        label.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        row.addView(label);

        Switch sw = new Switch(this);
        sw.setChecked(initial);
        sw.setOnCheckedChangeListener((buttonView, isChecked) -> onToggle.accept(isChecked));
        row.addView(sw);
        return row;
    }

    private Button createPrimaryButton(String label) {
        Button btn = new Button(this);
        btn.setAllCaps(false);
        btn.setText(label);
        btn.setTextColor(colorAccentText);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f);
        btn.setTypeface(Typeface.DEFAULT_BOLD);
        btn.setPadding(dp(16), dp(8), dp(16), dp(8));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(12));
        bg.setColor(colorAccent);
        btn.setBackground(bg);
        return btn;
    }

    private Button createMiniOrderButton(String label, boolean enabled) {
        Button btn = new Button(this);
        btn.setAllCaps(false);
        btn.setText(label);
        btn.setEnabled(enabled);
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        btn.setTextColor(enabled ? colorAccent : colorMuted);
        btn.setAlpha(enabled ? 1f : 0.35f);
        btn.setPadding(0, 0, 0, 0);
        btn.setLayoutParams(new LinearLayout.LayoutParams(dp(36), dp(36)));
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(8));
        bg.setColor(colorBg);
        bg.setStroke(dp(1), colorBorder);
        btn.setBackground(bg);
        return btn;
    }

    private TextView createSectionLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(colorMuted);
        tv.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f);
        tv.setTypeface(Typeface.DEFAULT_BOLD);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = dp(16);
        lp.bottomMargin = dp(6);
        lp.leftMargin = dp(4);
        tv.setLayoutParams(lp);
        return tv;
    }

    private LinearLayout createPanel() {
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(dp(14));
        bg.setColor(colorSurface);
        bg.setStroke(dp(1), colorBorder);
        panel.setBackground(bg);
        return panel;
    }

    private View createDivider() {
        View divider = new View(this);
        divider.setBackgroundColor(colorBorder);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        lp.leftMargin = dp(14);
        lp.rightMargin = dp(14);
        divider.setLayoutParams(lp);
        return divider;
    }

    private String getQuickActionLabel(String actionId) {
        switch (actionId) {
            case "refresh":
                return "Aggiornamento contenuti";
            case "search":
                return "Ricerca universale";
            case "saved":
                return "Articoli salvati";
            case "notifications":
                return "Notifiche";
            case "amazon":
                return "Cali di prezzo Amazon";
            case "sources":
                return "Filtri delle fonti";
            case "tts":
                return "Lettura vocale";
            case "open_app":
            default:
                return "Apertura dell'app";
        }
    }

    private void saveAndFinish() {
        List<String> finalQuickActions = new ArrayList<>();
        for (String id : orderedQuickActions) {
            if (enabledQuickActions.contains(id)) {
                finalQuickActions.add(id);
            }
        }
        config.quickActions = finalQuickActions;

        FeedWidgetStore.saveWidgetConfig(this, appWidgetId, config);

        AppWidgetManager manager = AppWidgetManager.getInstance(this);
        FeedWidgetProvider.updateSingleWidget(this, manager, appWidgetId, false);
        manager.notifyAppWidgetViewDataChanged(appWidgetId, R.id.widget_list);

        Intent resultValue = new Intent();
        resultValue.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        setResult(RESULT_OK, resultValue);
        finish();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
