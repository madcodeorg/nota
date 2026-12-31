import AuthenticationServices
import Capacitor
import Foundation
import Security

public class AuthPlugin: CAPPlugin, CAPBridgedPlugin {
  public let identifier = "AuthPlugin"
  public let jsName = "Auth"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "signInWithApple", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signInMagicLink", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signInOauth", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signInPassword", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
  ]

  @MainActor private var appleSignIn: AppleSignIn?

  @objc public func signInWithApple(_ call: CAPPluginCall) {
    Task { @MainActor in
      guard let nonce = call.getString("nonce"), !nonce.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
        call.reject("Missing Apple sign-in nonce", "INVALID_NONCE")
        return
      }
      guard let bridge, let window = bridge.viewController?.viewIfLoaded?.window,
            window.windowScene?.activationState == .foregroundActive else {
        call.unavailable("Apple sign-in requires an active window")
        return
      }

      // Capacitor drops saved calls on navigation. A new page can retire the old sheet.
      if let pending = appleSignIn {
        guard bridge.savedCall(withID: pending.call.callbackId) !== pending.call else {
          call.reject("Apple sign-in is already in progress", "IN_PROGRESS")
          return
        }
        appleSignIn = nil
        pending.controller.cancel()
      }

      let pending = AppleSignIn(call: call, nonce: nonce, window: window)
      bridge.saveCall(call)
      appleSignIn = pending
      pending.controller.delegate = self
      pending.controller.performRequests()
    }
  }

  @objc public func signInMagicLink(_ call: CAPPluginCall) {
    Task {
      do {
        let endpoint = try call.getStringEnsure("endpoint")
        let email = try call.getStringEnsure("email")
        let token = try call.getStringEnsure("token")
        let clientNonce = call.getString("clientNonce")

        let (data, response) = try await self.fetch(endpoint, method: "POST", action: "/api/auth/magic-link", headers: [:], body: ["email": email, "token": token, "client_nonce": clientNonce])

        if response.statusCode >= 400 {
          if let textBody = String(data: data, encoding: .utf8) {
            call.reject(textBody)
          } else {
            call.reject("Failed to sign in")
          }
          return
        }

        guard let token = try self.tokenFromCookie(endpoint) else {
          call.reject("token not found")
          return
        }

        call.resolve(["token": token])
      } catch {
        call.reject("Failed to sign in, \(error)", nil, error)
      }
    }
  }

  @objc public func signInOauth(_ call: CAPPluginCall) {
    Task {
      do {
        let endpoint = try call.getStringEnsure("endpoint")
        let code = try call.getStringEnsure("code")
        let state = try call.getStringEnsure("state")
        let clientNonce = call.getString("clientNonce")

        let (data, response) = try await self.fetch(endpoint, method: "POST", action: "/api/oauth/callback", headers: [:], body: ["code": code, "state": state, "client_nonce": clientNonce])

        if response.statusCode >= 400 {
          if let textBody = String(data: data, encoding: .utf8) {
            call.reject(textBody)
          } else {
            call.reject("Failed to sign in")
          }
          return
        }

        guard let token = try self.tokenFromCookie(endpoint) else {
          call.reject("token not found")
          return
        }

        call.resolve(["token": token])
      } catch {
        call.reject("Failed to sign in, \(error)", nil, error)
      }
    }
  }

  @objc public func signInPassword(_ call: CAPPluginCall) {
    Task {
      do {
        let endpoint = try call.getStringEnsure("endpoint")
        let email = try call.getStringEnsure("email")
        let password = try call.getStringEnsure("password")
        let verifyToken = call.getString("verifyToken")
        let challenge = call.getString("challenge")

        let (data, response) = try await self.fetch(endpoint, method: "POST", action: "/api/auth/sign-in", headers: [
          "x-captcha-token": verifyToken,
          "x-captcha-challenge": challenge,
        ], body: ["email": email, "password": password])

        if response.statusCode >= 400 {
          if let textBody = String(data: data, encoding: .utf8) {
            call.reject(textBody)
          } else {
            call.reject("Failed to sign in")
          }
          return
        }

        guard let token = try self.tokenFromCookie(endpoint) else {
          call.reject("token not found")
          return
        }

        call.resolve(["token": token])
      } catch {
        call.reject("Failed to sign in, \(error)", nil, error)
      }
    }
  }

  @objc public func signOut(_ call: CAPPluginCall) {
    Task {
      do {
        let endpoint = try call.getStringEnsure("endpoint")
        let csrfToken = try self.csrfTokenFromCookie(endpoint)

        let (data, response) = try await self.fetch(endpoint, method: "POST", action: "/api/auth/sign-out", headers: [
          "x-nota-csrf-token": csrfToken,
        ], body: nil)

        if response.statusCode >= 400 {
          if let textBody = String(data: data, encoding: .utf8) {
            call.reject(textBody)
          } else {
            call.reject("Failed to sign out")
          }
          return
        }

        call.resolve(["ok": true])
      } catch {
        call.reject("Failed to sign out, \(error)", nil, error)
      }
    }
  }

  private func tokenFromCookie(_ endpoint: String) throws -> String? {
    guard let endpointUrl = URL(string: endpoint) else {
      throw AuthError.invalidEndpoint
    }

    if let cookie = HTTPCookieStorage.shared.cookies(for: endpointUrl)?.first(where: {
      $0.name == "nota_session"
    }) {
      return cookie.value
    } else {
      return nil
    }
  }

  private func csrfTokenFromCookie(_ endpoint: String) throws -> String? {
    guard let endpointUrl = URL(string: endpoint) else {
      throw AuthError.invalidEndpoint
    }

    return HTTPCookieStorage.shared.cookies(for: endpointUrl)?.first(where: {
      $0.name == "nota_csrf_token"
    })?.value
  }

  private func fetch(_ endpoint: String, method: String, action: String, headers: [String: String?], body: Encodable?) async throws -> (Data, HTTPURLResponse) {
    guard let targetUrl = URL(string: "\(endpoint)\(action)") else {
      throw AuthError.invalidEndpoint
    }

    var request = URLRequest(url: targetUrl)
    request.httpMethod = method
    request.httpShouldHandleCookies = true
    for (key, value) in headers {
      request.setValue(value, forHTTPHeaderField: key)
    }
    if body != nil {
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = try JSONEncoder().encode(body!)
    }
    request.setValue(AppConfigManager.getNotaVersion(), forHTTPHeaderField: "x-nota-version")
    request.timeoutInterval = 10 // time out 10s

    let (data, response) = try await URLSession.shared.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw AuthError.internalError
    }
    return (data, httpResponse)
  }
}

@MainActor
private final class AppleSignIn: NSObject, ASAuthorizationControllerPresentationContextProviding {
  let call: CAPPluginCall
  let controller: ASAuthorizationController
  let state = UUID().uuidString
  let window: ASPresentationAnchor

  init(call: CAPPluginCall, nonce: String, window: ASPresentationAnchor) {
    self.call = call
    self.window = window
    let request = ASAuthorizationAppleIDProvider().createRequest()
    request.requestedScopes = [.email]
    request.nonce = nonce
    request.state = state
    controller = ASAuthorizationController(authorizationRequests: [request])
    super.init()
    controller.presentationContextProvider = self
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    window
  }
}

@MainActor
extension AuthPlugin: ASAuthorizationControllerDelegate {
  private func finishAppleSignIn(_ controller: ASAuthorizationController) -> AppleSignIn? {
    guard let pending = appleSignIn, pending.controller === controller else { return nil }
    appleSignIn = nil
    guard let bridge, bridge.savedCall(withID: pending.call.callbackId) === pending.call else { return nil }
    bridge.releaseCall(pending.call)
    return pending
  }

  public func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
    guard let pending = finishAppleSignIn(controller) else { return }
    guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
          credential.state == pending.state,
          let data = credential.authorizationCode,
          let code = String(data: data, encoding: .utf8), !code.isEmpty else {
      pending.call.reject("Invalid Apple sign-in response", "INVALID_RESPONSE")
      return
    }
    pending.call.resolve(["code": code])
  }

  public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
    guard let pending = finishAppleSignIn(controller) else { return }
    if (error as? ASAuthorizationError)?.code == .canceled {
      pending.call.reject("Apple sign-in was canceled", "CANCELED")
    } else {
      pending.call.reject("Apple sign-in failed", "SIGN_IN_FAILED")
    }
  }
}

enum AuthError: Error {
  case invalidEndpoint, internalError
}

@objc(SecureStoragePlugin)
public class SecureStoragePlugin: CAPPlugin, CAPBridgedPlugin {
  private static let keychainService = "app.nota.pro.secure-storage"

  public let identifier = "SecureStoragePlugin"
  public let jsName = "NotaSecureStorage"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "getItem", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "setItem", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "removeItem", returnType: CAPPluginReturnPromise),
  ]

  @objc public func getItem(_ call: CAPPluginCall) {
    do {
      let key = try call.getStringEnsure("key")
      var query = baseQuery(for: key)
      query[kSecReturnData as String] = true
      query[kSecMatchLimit as String] = kSecMatchLimitOne

      var item: CFTypeRef?
      let status = SecItemCopyMatching(query as CFDictionary, &item)
      if status == errSecItemNotFound {
        call.resolve(["value": NSNull()])
        return
      }
      guard status == errSecSuccess,
            let data = item as? Data,
            let value = String(data: data, encoding: .utf8)
      else {
        call.reject("Failed to read secure item (\(status))")
        return
      }
      call.resolve(["value": value])
    } catch {
      call.reject("Failed to read secure item: \(error)", nil, error)
    }
  }

  @objc public func setItem(_ call: CAPPluginCall) {
    do {
      let key = try call.getStringEnsure("key")
      let value = try call.getStringEnsure("value")
      guard let data = value.data(using: .utf8) else {
        call.reject("Invalid UTF-8 value")
        return
      }

      let query = baseQuery(for: key)
      SecItemDelete(query as CFDictionary)

      var addQuery = query
      addQuery[kSecValueData as String] = data
      addQuery[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

      let status = SecItemAdd(addQuery as CFDictionary, nil)
      guard status == errSecSuccess else {
        call.reject("Failed to store secure item (\(status))")
        return
      }
      call.resolve()
    } catch {
      call.reject("Failed to store secure item: \(error)", nil, error)
    }
  }

  @objc public func removeItem(_ call: CAPPluginCall) {
    do {
      let key = try call.getStringEnsure("key")
      let status = SecItemDelete(baseQuery(for: key) as CFDictionary)
      guard status == errSecSuccess || status == errSecItemNotFound else {
        call.reject("Failed to delete secure item (\(status))")
        return
      }
      call.resolve()
    } catch {
      call.reject("Failed to delete secure item: \(error)", nil, error)
    }
  }

  private func baseQuery(for key: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: Self.keychainService,
      kSecAttrAccount as String: key,
    ]
  }
}
