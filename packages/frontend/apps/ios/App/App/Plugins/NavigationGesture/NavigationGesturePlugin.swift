import Capacitor
import Foundation

@objc(NavigationGesturePlugin)
public class NavigationGesturePlugin: CAPPlugin, CAPBridgedPlugin {
  public let identifier = "NavigationGesturePlugin"
  public let jsName = "NavigationGesture"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "isEnabled", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "enable", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "disable", returnType: CAPPluginReturnPromise),
  ]

  @objc func isEnabled(_ call: CAPPluginCall) {
    DispatchQueue.main.async {
      let enabled = self.bridge?.webView?.allowsBackForwardNavigationGestures ?? true
      call.resolve(["value": enabled])
    }
  }

  @objc func enable(_ call: CAPPluginCall) {
    DispatchQueue.main.async {
      self.bridge?.webView?.allowsBackForwardNavigationGestures = true
      call.resolve([:])
    }
  }

  @objc func disable(_ call: CAPPluginCall) {
    DispatchQueue.main.async {
      self.bridge?.webView?.allowsBackForwardNavigationGestures = false
      call.resolve([:])
    }
  }
}
