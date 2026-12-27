import com.android.apksig.ApkVerifier;
import java.io.File;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.HexFormat;
import java.util.SortedSet;
import java.util.TreeSet;

/**
 * Verify both APK signatures and compare the actual signer certificates.
 * Uses the same apksig library shipped with the Android SDK apksigner tool.
 * Fails closed for unsigned, invalid, or incompatible APKs.
 */
public class VerifyApkUpgrade {
    private static SortedSet<String> signerFingerprints(String path) throws Exception {
        ApkVerifier.Result result = new ApkVerifier.Builder(new File(path)).build().verify();
        if (!result.isVerified()) {
            throw new IllegalStateException("APK signature verification failed: " + path + " " + result.getErrors());
        }
        SortedSet<String> fingerprints = new TreeSet<>();
        for (X509Certificate cert : result.getSignerCertificates()) {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(cert.getEncoded());
            fingerprints.add(HexFormat.of().formatHex(digest));
        }
        if (fingerprints.isEmpty()) throw new IllegalStateException("No verified signer certificates: " + path);
        return fingerprints;
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("Expected previous and new APK paths");
        SortedSet<String> previous = signerFingerprints(args[0]);
        SortedSet<String> candidate = signerFingerprints(args[1]);
        System.out.println("Previous APK signer SHA-256: " + previous);
        System.out.println("Candidate APK signer SHA-256: " + candidate);
        if (!previous.equals(candidate)) {
            throw new IllegalStateException("APK signer mismatch: cannot install over previous release.");
        }
        System.out.println("Verified signer SHA-256: " + candidate.first());
    }
}
