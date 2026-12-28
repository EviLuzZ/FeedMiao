package app.sfoglia.rss;

import org.junit.Test;
import static org.junit.Assert.assertEquals;

public class AmazonOfferAmountTest {
    @Test public void acceptsSingleLocalizedPrices() {
        assertEquals(69.29, AmazonOfferAmount.parse("69,29 €"), 0.001);
        assertEquals(1299.99, AmazonOfferAmount.parse("€1.299,99"), 0.001);
        assertEquals(1299.99, AmazonOfferAmount.parse("$1,299.99"), 0.001);
        assertEquals(69.29, AmazonOfferAmount.parse("69,29&nbsp;&euro;"), 0.001);
    }
    @Test public void onlyReadsScopedCurrentPrice() {
        String block = "<div id=\"corePriceDisplay_mobile_feature_div\"><span class=\"a-price pricePerUnit\"><span class=\"a-offscreen\">5,77 €</span></span><span class=\"a-price priceToPay\"><span class=\"a-offscreen\">69,29 €</span></span></div>";
        String recommendation = "<div><span class=\"a-price\"><span class=\"a-offscreen\">1,00 €</span></span></div>";
        assertEquals(69.29, AmazonOfferAmount.extract(block + recommendation), 0.001);
        assertEquals(-1.0, AmazonOfferAmount.extract(block.replace("69,29 €", "69,29 € / mese") + recommendation), 0.001);
        assertEquals(-1.0, AmazonOfferAmount.extract(recommendation), 0.001);
    }
    @Test public void rejectsAmbiguousAndPartialPrices() {
        for (String value : new String[]{"69,29 € / mese","10 - 20 €","69,29 € 80,00 €","-10 €","10,00,00","0 €"}) {
            assertEquals(-1.0, AmazonOfferAmount.parse(value), 0.001);
        }
    }
}
