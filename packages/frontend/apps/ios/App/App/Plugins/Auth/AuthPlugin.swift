import Capacitor
import Foundation
import Security

public class AuthPlugin: CAPPlugin, CAPBridgedPlugin {
  public let identifier = "AuthPlugin"
  public let jsName = "Auth"
  public let pluginMethods: [CAPPluginMethod] = [
    CAPPluginMethod(name: "signInMagicLink", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signInOauth", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signInPassword", returnType: CAPPluginReturnPromise),
    CAPPluginMethod(name: "signOut", returnType: CAPPluginReturnPromise),
  ]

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
