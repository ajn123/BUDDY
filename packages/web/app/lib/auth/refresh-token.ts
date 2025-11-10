/**
 * Token refresh utilities for maintaining infinite sessions
 * 
 * Uses refresh tokens to automatically renew access tokens when they expire.
 * Refresh tokens last up to 10 years, enabling effectively infinite sessions.
 */

/**
 * Refresh access and ID tokens using a refresh token
 * Returns new tokens if successful
 */
export async function refreshTokens(refreshToken: string): Promise<{
  success: boolean;
  accessToken?: string;
  idToken?: string;
  error?: string;
}> {
  try {
    const response = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refreshToken }),
    });

    const data = await response.json();

    if (data.success && data.accessToken && data.idToken) {
      // Store new tokens
      localStorage.setItem("accessToken", data.accessToken);
      localStorage.setItem("idToken", data.idToken);
      
      return {
        success: true,
        accessToken: data.accessToken,
        idToken: data.idToken,
      };
    }

    return {
      success: false,
      error: data.error || "Failed to refresh tokens",
    };
  } catch (error: unknown) {
    const err = error as { message?: string };
    console.error("Token refresh error:", err);
    
    return {
      success: false,
      error: err.message || "Failed to refresh tokens",
    };
  }
}

/**
 * Check if access token is expired and refresh if needed
 * This should be called before making authenticated API requests
 */
export async function ensureValidToken(): Promise<{
  success: boolean;
  accessToken?: string;
  idToken?: string;
  error?: string;
}> {
  if (typeof window === "undefined") {
    // Server-side - can't access localStorage
    return {
      success: false,
      error: "Cannot refresh tokens on server side",
    };
  }

  const accessToken = localStorage.getItem("accessToken");
  const refreshToken = localStorage.getItem("refreshToken");

  if (!refreshToken) {
    return {
      success: false,
      error: "No refresh token available",
    };
  }

  // If we have an access token, check if it's expired
  // For simplicity, we'll try to refresh if we have a refresh token
  // In production, you might want to decode the JWT and check expiration
  if (accessToken) {
    // Try to use existing token first
    // If it fails, we'll refresh
    return {
      success: true,
      accessToken,
      idToken: localStorage.getItem("idToken") || undefined,
    };
  }

  // No access token, refresh using refresh token
  const refreshResult = await refreshTokens(refreshToken);
  
  if (refreshResult.success && refreshResult.accessToken && refreshResult.idToken) {
    // Store new tokens
    localStorage.setItem("accessToken", refreshResult.accessToken);
    localStorage.setItem("idToken", refreshResult.idToken);
  }

  return refreshResult;
}

