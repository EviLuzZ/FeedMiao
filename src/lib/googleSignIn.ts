import { browserPopupRedirectResolver, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, signInWithCredential, signInWithPopup, type User } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { nativeServices, isNativeAndroid } from './nativeServices';

export const canUseGoogleSignIn = () => !isNativeAndroid() || !!nativeServices();
async function nativeCredential() {
  const plugin = nativeServices();
  if (!plugin) throw Object.assign(new Error('Accesso Google richiede l’app aggiornata.'), {code:'auth/native-unavailable'});
  const {idToken} = await plugin.googleCredential();
  if (typeof idToken !== 'string' || !idToken) throw Object.assign(new Error('Credenziale Google non valida.'),{code:'auth/native-unavailable'});
  return GoogleAuthProvider.credential(idToken);
}
export async function signInGoogleAccount() {
  if (isNativeAndroid()) return signInWithCredential(auth, await nativeCredential());
  return signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
}
export async function reauthenticateGoogleAccount(user: User) {
  if (isNativeAndroid()) return reauthenticateWithCredential(user, await nativeCredential());
  return reauthenticateWithPopup(user, googleProvider, browserPopupRedirectResolver);
}
