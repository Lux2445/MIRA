import AVFoundation
import MediaPipeTasksVision
import React
import UIKit

@objc(MiraCameraManager)
class MiraCameraManager: RCTViewManager {
  override static func requiresMainQueueSetup() -> Bool { true }
  override func view() -> UIView! { MiraCameraView() }
}

final class MiraCameraView: UIView, AVCaptureVideoDataOutputSampleBufferDelegate {
  @objc var active = false { didSet { updateSession() } }
  @objc var frontCamera = true { didSet { if oldValue != frontCamera { updateSession(rebuild: true) } } }
  @objc var fps = 10
  @objc var onLandmarks: RCTDirectEventBlock?
  @objc var onCameraError: RCTDirectEventBlock?
  private let session = AVCaptureSession()
  private let queue = DispatchQueue(label: "mira.camera.analysis", qos: .userInitiated)
  private lazy var preview = AVCaptureVideoPreviewLayer(session: session)
  private var hand: HandLandmarker?
  private var pose: PoseLandmarker?
  private var configured = false
  private var lastTime = 0
  private var attached = false
  private var foreground = true

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .black
    preview.videoGravity = .resizeAspect
    layer.addSublayer(preview)
    NotificationCenter.default.addObserver(self, selector: #selector(background), name: UIApplication.didEnterBackgroundNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(resume), name: UIApplication.didBecomeActiveNotification, object: nil)
  }
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }
  override func layoutSubviews() { super.layoutSubviews(); preview.frame = bounds }
  override func didMoveToWindow() { super.didMoveToWindow(); attached = window != nil; updateSession() }
  @objc private func background() { foreground = false; updateSession() }
  @objc private func resume() { foreground = true; updateSession() }

  private func fail(_ message: String) { DispatchQueue.main.async { [weak self] in self?.onCameraError?(["message":message]) } }
  private func modelPath(_ name: String) throws -> String {
    let owner = Bundle(for: MiraCameraView.self)
    let url = owner.url(forResource: "MiraCameraModels", withExtension: "bundle") ?? Bundle.main.url(forResource: "MiraCameraModels", withExtension: "bundle")
    guard let url, let bundle = Bundle(url:url), let path = bundle.path(forResource:name,ofType:"task") else {
      throw NSError(domain:"MIRA",code:1,userInfo:[NSLocalizedDescriptionKey:"Не найдена модель \(name).task"])
    }
    return path
  }
  func updateSession(rebuild: Bool = false) {
    let shouldRun = active && attached && foreground
    let front = frontCamera
    let permission = AVCaptureDevice.authorizationStatus(for: .video)
    if shouldRun && permission == .notDetermined {
      AVCaptureDevice.requestAccess(for: .video) { [weak self] _ in DispatchQueue.main.async { self?.updateSession() } }
      return
    }
    if shouldRun && permission != .authorized { fail("Разрешите доступ к камере в настройках iPhone."); return }
    queue.async { [weak self] in
      guard let self else { return }
      if !shouldRun { if self.session.isRunning { self.session.stopRunning() }; return }
      do {
        if rebuild || !self.configured { try self.configure(front:front) }
        if !self.session.isRunning { self.session.startRunning() }
      } catch { self.fail("Ошибка камеры: \(error.localizedDescription)") }
    }
  }
  private func configure(front: Bool) throws {
    if hand == nil {
      let options = HandLandmarkerOptions()
      options.baseOptions.modelAssetPath = try modelPath("hand")
      options.runningMode = .video
      options.numHands = 2
      hand = try HandLandmarker(options:options)
      let body = PoseLandmarkerOptions()
      body.baseOptions.modelAssetPath = try modelPath("pose")
      body.runningMode = .video
      body.numPoses = 1
      pose = try PoseLandmarker(options:body)
    }
    session.beginConfiguration()
    defer { session.commitConfiguration() }
    session.inputs.forEach { session.removeInput($0) }
    session.outputs.forEach { session.removeOutput($0) }
    session.sessionPreset = .vga640x480
    guard let camera = AVCaptureDevice.default(.builtInWideAngleCamera, for:.video, position:front ? .front : .back) else {
      throw NSError(domain:"MIRA",code:2,userInfo:[NSLocalizedDescriptionKey:"Камера недоступна на этом устройстве"])
    }
    let input = try AVCaptureDeviceInput(device:camera)
    guard session.canAddInput(input) else { throw NSError(domain:"MIRA",code:3) }
    session.addInput(input)
    let output = AVCaptureVideoDataOutput()
    output.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String:kCVPixelFormatType_32BGRA]
    output.alwaysDiscardsLateVideoFrames = true
    output.setSampleBufferDelegate(self,queue:queue)
    guard session.canAddOutput(output) else { throw NSError(domain:"MIRA",code:4) }
    session.addOutput(output)
    // Portrait buffer, unmirrored inference. Mirroring is only applied to the preview and overlay.
    if let connection=output.connection(with:.video) {
      connection.videoOrientation = .portrait
      connection.automaticallyAdjustsVideoMirroring = false
      if connection.isVideoMirroringSupported { connection.isVideoMirrored = false }
    }
    DispatchQueue.main.async { [weak self] in
      guard let connection=self?.preview.connection else { return }
      connection.videoOrientation = .portrait
      connection.automaticallyAdjustsVideoMirroring = false
      if connection.isVideoMirroringSupported { connection.isVideoMirrored = front }
    }
    configured = true
  }
  func captureOutput(_ output: AVCaptureOutput, didOutput sample: CMSampleBuffer, from connection: AVCaptureConnection) {
    let time = Int(CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample))*1000)
    guard time-lastTime >= 1000/max(4,min(fps,15)), let hand, let pose, let pixel=CMSampleBufferGetImageBuffer(sample) else { return }
    lastTime = time
    do {
      let image = try MPImage(sampleBuffer:sample)
      let hands = try hand.detect(videoFrame:image,timestampInMilliseconds:time)
      let body = try pose.detect(videoFrame:image,timestampInMilliseconds:time)
      var frame:[String:Any] = ["leftHand":[],"rightHand":[],"pose":coordinates(body.landmarks.first ?? []),"face":[],"aspectRatio":Double(CVPixelBufferGetWidth(pixel))/Double(CVPixelBufferGetHeight(pixel))]
      for (index,points) in hands.landmarks.enumerated() {
        let side = hands.handedness[index].first?.categoryName == "Left" ? "leftHand" : "rightHand"
        frame[side] = coordinates(points)
      }
      DispatchQueue.main.async { [weak self] in guard let self,self.active,self.attached,self.foreground else { return }; self.onLandmarks?(frame) }
    } catch { fail("Ошибка анализа: \(error.localizedDescription)") }
  }
  private func coordinates(_ points:[NormalizedLandmark]) -> [[String:Float]] { points.map { ["x":$0.x,"y":$0.y,"z":$0.z] } }
  deinit {
    NotificationCenter.default.removeObserver(self)
    let capture = session
    queue.async { if capture.isRunning { capture.stopRunning() } }
  }
}
