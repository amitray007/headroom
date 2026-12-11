class Headroom < Formula
  desc "Self-hosted dashboard for all your AI plans"
  homepage "https://headroom.theblank.club"
  version "0.1.20"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/amitray007/headroom/releases/download/v0.1.20/headroom-darwin-arm64.tar.gz"
      sha256 "abb05840f8d2a07ddb92df1e1346c6ce9131d66056a8053df55b9a86b6f61a1c"
    end
    on_intel do
      url "https://github.com/amitray007/headroom/releases/download/v0.1.20/headroom-darwin-x64.tar.gz"
      sha256 "9ba97f27b3fe599c009cf3ec112ec02db355e6ef245b18c05e1e9d9391ffd1fe"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/amitray007/headroom/releases/download/v0.1.20/headroom-linux-arm64.tar.gz"
      sha256 "8660db7af643a8e0fc428d59ec3777c8b78acbdacd8983531df7d39eb135ddf4"
    end
    on_intel do
      url "https://github.com/amitray007/headroom/releases/download/v0.1.20/headroom-linux-x64.tar.gz"
      sha256 "0a46eacdfa6a33c244e209fca9a73a34306cf4d3caf9d38ba3209ad35a024768"
    end
  end

  def install
    bin.install "headroom"
    prefix.install "THIRD_PARTY_NOTICES.md"
  end

  service do
    run [opt_bin/"headroom", "start"]
    keep_alive true
    log_path var/"log/headroom.log"
    error_log_path var/"log/headroom.log"
  end

  def caveats
    <<~EOS
      Open the dashboard:
        headroom --open

      Start Headroom now and at every login:
        brew services start headroom
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/headroom --version")
  end
end
