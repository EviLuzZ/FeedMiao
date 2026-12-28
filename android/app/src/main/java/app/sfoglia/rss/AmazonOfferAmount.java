package app.sfoglia.rss;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Strict single monetary amount used by background price readings. */
final class AmazonOfferAmount {
    private static final String CURRENCY = "(?:US\\$|CA\\$|AU\\$|R\\$|CDN\\$|EUR|USD|GBP|CAD|AUD|MXN|JPY|INR|BRL|PLN|SEK|CHF|TRY|AED|SAR|zł|kr|[€$£¥₹])";
    private static final Pattern BUYBOX = Pattern.compile("<div\\b[^>]*\\sid=\"(?:corePriceDisplay_desktop_feature_div|corePriceDisplay_mobile_feature_div|corePrice_feature_div|corePrice_mobile_feature_div|apex_offerDisplay_desktop|apex_offerDisplay_mobile|mobile_qualifiedBuyBox|qualifiedBuyBox|newAccordionRow_0|tp_price_block_total_price_ww)\"[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern PRICE = Pattern.compile("<(span|div)\\b[^>]*\\sclass=\"([^\"]*)\"[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern OFFSCREEN = Pattern.compile("<span\\b[^>]*\\sclass=\"[^\"]*\\ba-offscreen\\b[^\"]*\"[^>]*>([^<]+)<", Pattern.CASE_INSENSITIVE);
    private static final Pattern LEGACY = Pattern.compile("id=\"(?:priceblock_dealprice|priceblock_ourprice|priceblock_saleprice|price_inside_buybox|newBuyBoxPrice)\"[^>]*>([^<]+)<", Pattern.CASE_INSENSITIVE);

    private static final Pattern DIV_TAG = Pattern.compile("<(/?)div\\b[^>]*>", Pattern.CASE_INSENSITIVE);
    private static final Pattern SPAN_TAG = Pattern.compile("<(/?)span\\b[^>]*>", Pattern.CASE_INSENSITIVE);

    /** Scan only closed, bounded buy-box elements; never spill into adjacent offers. */
    private static String body(String html, int start, String tag, int maxLength) {
        int end = Math.min(html.length(), start + maxLength);
        Matcher tags = ("div".equals(tag) ? DIV_TAG : SPAN_TAG).matcher(html);
        tags.region(start, end);
        int depth = 1;
        while (tags.find()) {
            if (tags.group(1).isEmpty()) depth++;
            else if (--depth == 0) return html.substring(start, tags.start());
        }
        return "";
    }

    private static boolean hasClass(String classes, String name) {
        for (String token : classes.split("\\s+")) if (name.equalsIgnoreCase(token)) return true;
        return false;
    }

    static double extract(String html) {
        if (html == null || html.isEmpty()) return -1.0;
        List<String> blocks = new ArrayList<>();
        Matcher box = BUYBOX.matcher(html);
        for (int examined = 0; examined < 12 && box.find(); examined++) {
            String content = body(html, box.end(), "div", 18000);
            if (!content.isEmpty()) blocks.add(content);
        }
        for (String preferred : new String[]{"priceToPay", "a-price"}) {
            for (String block : blocks) {
                Matcher prices = PRICE.matcher(block);
                while (prices.find()) {
                    String classes = prices.group(2);
                    if (!hasClass(classes, preferred) || hasClass(classes, "a-text-price") || hasClass(classes, "pricePerUnit") || hasClass(classes, "basisPrice")) continue;
                    String content = body(block, prices.end(), prices.group(1).toLowerCase(java.util.Locale.ROOT), 2200);
                    if (content.isEmpty() || content.contains("pricePerUnit") || content.contains("a-text-price") || content.contains("basisPrice")) continue;
                    Matcher offscreen = OFFSCREEN.matcher(content);
                    if (offscreen.find()) {
                        double amount = parse(offscreen.group(1));
                        if (amount > 0) return amount;
                    }
                }
            }
        }
        Matcher legacy = LEGACY.matcher(html);
        while (legacy.find()) {
            double amount = parse(legacy.group(1));
            if (amount > 0) return amount;
        }
        return -1.0;
    }

    private AmazonOfferAmount() {}

    static double parse(String raw) {
        if (raw == null || raw.length() > 80) return -1.0;
        String cleaned = raw.replace("&nbsp;", " ").replace("&#160;", " ")
            .replace("&euro;", "€").replace("&#8364;", "€")
            .replace('\u00a0', ' ').replace('\u202f', ' ').trim()
            .replaceFirst("(?i)^" + CURRENCY + "\\s*", "")
            .replaceFirst("(?i)\\s*" + CURRENCY + "$", "").trim();
        if (!cleaned.matches("(?:[0-9]+(?:[.,][0-9]{1,2})?|[0-9]{1,3}(?:\\.[0-9]{3})+(?:,[0-9]{1,2})?|[0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]{1,2})?|[0-9]{1,3}(?: [0-9]{3})+(?:[.,][0-9]{1,2})?)")) return -1.0;
        int last = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'));
        boolean decimal = last >= 0 && cleaned.length() - last - 1 <= 2;
        String normalized = decimal ? cleaned.substring(0,last).replaceAll("[., ]", "") + "." + cleaned.substring(last+1) : cleaned.replaceAll("[., ]", "");
        try {
            double amount = Double.parseDouble(normalized);
            return Double.isFinite(amount) && amount > 0 && amount <= 250000 ? Math.round(amount * 100.0) / 100.0 : -1.0;
        } catch (NumberFormatException ignored) {
            return -1.0;
        }
    }
}
