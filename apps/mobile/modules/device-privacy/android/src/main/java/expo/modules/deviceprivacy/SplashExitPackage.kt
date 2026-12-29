package expo.modules.deviceprivacy

import android.app.Activity
import android.content.Context
import android.os.Build
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * expo-splash-screen fades the splash screen itself: Android 12+ then hands the app a copy of it,
 * whose symbol is drawn some 100 ms late, so it blinks. Without that listener, the system removes its
 * own splash screen. Autolinked by its name; runs after `SplashScreenManager.registerOnActivity`.
 */
class SplashExitPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(
      object : ReactActivityLifecycleListener {
        override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            activity.splashScreen.clearOnExitAnimationListener()
          }
        }
      },
    )
}
