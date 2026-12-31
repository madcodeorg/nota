require 'fileutils'
require 'json'
require 'tmpdir'

# Exercise the real lane without contacting Apple or modifying the Xcode project.
def default_platform(*) end
def platform(*)
  yield
end
def desc(*) end
def lane(name, &block)
  @beta = block if name == :beta
end
def app_store_connect_api_key(*) end
def app_store_build_number(*)
  8
end
def increment_build_number(build_number:, **)
  @build = build_number
end
def build_app(export_options:, **)
  @options = export_options
end

module UI
  class Rejected < StandardError; end
  def self.user_error!(message)
    raise Rejected, message
  end
end

ENV.delete('BUILD_TARGET')
ENV.delete('NOTA_MOBILE_UPDATE_CHANNEL')
ENV.delete('NOTA_MOBILE_BUILD')
Dir.mktmpdir do |tmp|
  FileUtils.mkdir_p("#{tmp}/fastlane")
  FileUtils.mkdir_p("#{tmp}/App/public")
  FileUtils.cp("#{__dir__}/Fastfile", "#{tmp}/fastlane/Fastfile")
  Dir.chdir("#{tmp}/fastlane") do
    load './Fastfile'
    @beta.call
    raise 'Unstamped builds should advance automatically' unless @build == 9

    ENV['NOTA_MOBILE_UPDATE_CHANNEL'] = 'stable'
    ENV['NOTA_MOBILE_BUILD'] = '12'
    path = '../App/public/nota-mobile-update.json'
    stamp = { schema: 1, platform: 'ios', channel: 'stable', appId: 'app.nota.pro', sequence: 0, nativeBuild: 12 }
    [nil, stamp.merge(nativeBuild: 11), stamp.merge(sequence: 1), stamp.merge(platform: 'android')].each do |invalid|
      File.write(path, JSON.generate(invalid)) if invalid
      @build = nil
      begin
        @beta.call
        raise 'Accepted an incompatible web bundle'
      rescue UI::Rejected
        raise 'Changed Xcode before checking the stamp' if @build
      end
    end

    File.write(path, JSON.generate(stamp))
    @beta.call
    raise 'Archive or export can change the stamped build' unless @build == 12 && @options[:manageAppVersionAndBuildNumber] == false
  end
end
