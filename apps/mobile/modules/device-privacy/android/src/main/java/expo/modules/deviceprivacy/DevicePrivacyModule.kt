package expo.modules.deviceprivacy

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DevicePrivacyModule : Module() {
  // The flag belongs to one activity instance: remembered to set it again on a recreated activity.
  private var hidesRecentsPreview = false

  override fun definition() = ModuleDefinition {
    Name("DevicePrivacy")

    // allowBackup is false (D57): Android backs nothing of the app up, no path to flag.
    Function("excludeFromBackup") { _: String -> }

    // D57 hides the app switcher preview but allows screenshots. expo-screen-capture only offers
    // FLAG_SECURE, which blocks both; this blanks the recents thumbnail alone (API 33+).
    Function("hideRecentsPreview") {
      hidesRecentsPreview = true
      applyRecentsPreview()
    }

    OnActivityEntersForeground {
      if (hidesRecentsPreview) {
        applyRecentsPreview()
      }
    }
  }

  private fun applyRecentsPreview() {
    // Below API 33 the platform has no such switch: the preview stays (accepted by the owner).
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
      return
    }
    val activity = appContext.currentActivity ?: return
    activity.runOnUiThread { activity.setRecentsScreenshotEnabled(false) }
  }
}
