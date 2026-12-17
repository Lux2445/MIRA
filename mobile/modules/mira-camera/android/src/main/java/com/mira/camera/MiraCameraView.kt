package com.mira.camera

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import android.os.SystemClock
import android.util.Size
import android.widget.FrameLayout
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.UIManagerHelper
import com.facebook.react.uimanager.events.Event
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.components.containers.NormalizedLandmark
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.handlandmarker.HandLandmarker
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import java.util.concurrent.Executors

// Camera frames and MediaPipe stay on one background executor. Only small coordinates cross RN.
class MiraCameraView(private val react: ThemedReactContext) : FrameLayout(react), LifecycleEventListener {
  @Volatile var active = false
  @Volatile var front = true
  @Volatile var fps = 10
  private val preview = PreviewView(react)
  private val worker = Executors.newSingleThreadExecutor()
  private var provider: ProcessCameraProvider? = null
  private var analysis: ImageAnalysis? = null
  private var cameraPreview: Preview? = null
  private var hands: HandLandmarker? = null
  private var pose: PoseLandmarker? = null
  @Volatile private var disposed = false
  private var resumed = true
  private var binding = false
  private var generation = 0
  private var lastTime = 0L

  init {
    preview.scaleType = PreviewView.ScaleType.FIT_CENTER
    preview.implementationMode = PreviewView.ImplementationMode.COMPATIBLE
    addView(preview, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
    react.addLifecycleEventListener(this)
  }
  override fun onAttachedToWindow() { super.onAttachedToWindow(); updateCamera() }
  override fun onDetachedFromWindow() { stopCamera(); super.onDetachedFromWindow() }
  override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) { preview.layout(0, 0, r-l, b-t) }
  // CameraX adds its TextureView asynchronously. RN owns the outer layout,
  // so explicitly measure/layout the native subtree after these requests.
  override fun requestLayout() {
    super.requestLayout()
    post {
      if (!disposed && width > 0 && height > 0) {
        measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY),
          MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
        layout(left, top, right, bottom)
        preview.layout(0, 0, width, height)
      }
    }
  }

  fun updateCamera(restart: Boolean = false) {
    if (disposed) return
    if (restart || !active || !resumed) stopCamera()
    if (!active || !resumed || !isAttachedToWindow || analysis != null || binding) return
    if (ContextCompat.checkSelfPermission(react, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) { fail("Разрешите доступ к камере в настройках телефона."); return }
    val owner = react.currentActivity as? LifecycleOwner ?: run { fail("Не удалось подключить камеру к приложению."); return }
    binding = true
    val id = ++generation
    val future = ProcessCameraProvider.getInstance(react)
    future.addListener({
      if (id != generation || disposed || !active || !resumed) return@addListener
      binding = false
      try {
        provider = future.get()
        val rotation = display?.rotation ?: 0
        val p = Preview.Builder().setTargetResolution(Size(640, 480)).setTargetRotation(rotation).build()
        p.setSurfaceProvider(preview.surfaceProvider)
        val a = ImageAnalysis.Builder().setTargetResolution(Size(640, 480)).setTargetRotation(rotation)
          .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build()
        a.setAnalyzer(worker) { image ->
          try {
            val now = SystemClock.uptimeMillis()
            if (disposed || !active || now-lastTime < 1000/fps) return@setAnalyzer
            lastTime = now
            initializeModels()
            val raw = image.toBitmap()
            val matrix = Matrix().apply { postRotate(image.imageInfo.rotationDegrees.toFloat()) }
            val upright = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
            val mp = BitmapImageBuilder(upright).build()
            try {
              val result = hands!!.detectForVideo(mp, now)
              val body = pose!!.detectForVideo(mp, now)
              val frame = Arguments.createMap()
              frame.putArray("leftHand", Arguments.createArray()); frame.putArray("rightHand", Arguments.createArray())
              result.landmarks().forEachIndexed { i, points ->
                val name = if (result.handedness()[i][0].categoryName() == "Left") "leftHand" else "rightHand"
                frame.putArray(name, coordinates(points))
              }
              frame.putArray("pose", coordinates(body.landmarks().firstOrNull() ?: emptyList()))
              frame.putArray("face", Arguments.createArray())
              frame.putDouble("aspectRatio", upright.width.toDouble()/upright.height)
              emit("topLandmarks", frame)
            } finally { mp.close(); if (upright !== raw) upright.recycle(); raw.recycle() }
          } catch (e: Exception) { active = false; fail("Ошибка камеры: ${e.localizedMessage}") }
          finally { image.close() }
        }
        cameraPreview = p; analysis = a
        val selector = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
        provider!!.bindToLifecycle(owner, selector, p, a)
      } catch (e: Exception) { stopCamera(); fail("Не удалось открыть камеру: ${e.localizedMessage}") }
    }, ContextCompat.getMainExecutor(react))
  }
  private fun initializeModels() {
    if (hands == null) hands = HandLandmarker.createFromOptions(react, HandLandmarker.HandLandmarkerOptions.builder()
      .setBaseOptions(BaseOptions.builder().setModelAssetPath("hand.task").build()).setRunningMode(RunningMode.VIDEO).setNumHands(2).build())
    if (pose == null) pose = PoseLandmarker.createFromOptions(react, PoseLandmarker.PoseLandmarkerOptions.builder()
      .setBaseOptions(BaseOptions.builder().setModelAssetPath("pose.task").build()).setRunningMode(RunningMode.VIDEO).setNumPoses(1).build())
  }
  private fun coordinates(points: List<NormalizedLandmark>) = Arguments.createArray().apply {
    points.forEach { p -> pushMap(Arguments.createMap().apply { putDouble("x", p.x().toDouble()); putDouble("y", p.y().toDouble()); putDouble("z", p.z().toDouble()) }) }
  }
  private fun emit(name: String, data: WritableMap) {
    post { if (!disposed && id != NO_ID) UIManagerHelper.getEventDispatcherForReactTag(react, id)?.dispatchEvent(CameraEvent(UIManagerHelper.getSurfaceId(this), id, name, data)) }
  }
  private fun fail(message: String) { emit("topCameraError", Arguments.createMap().apply { putString("message", message) }) }
  private fun stopCamera() { generation++; binding = false; analysis?.clearAnalyzer(); analysis?.let { provider?.unbind(it) }; cameraPreview?.let { provider?.unbind(it) }; analysis=null;cameraPreview=null }
  fun dispose() { if (disposed) return; disposed=true;active=false;stopCamera();react.removeLifecycleEventListener(this);worker.execute { hands?.close();pose?.close();hands=null;pose=null };worker.shutdown() }
  override fun onHostResume() { resumed=true;updateCamera() }
  override fun onHostPause() { resumed=false;stopCamera() }
  override fun onHostDestroy() { dispose() }
}
private class CameraEvent(surface: Int, tag: Int, private val name: String, private val data: WritableMap) : Event<CameraEvent>(surface, tag) {
  override fun getEventName() = name
  override fun getEventData() = data
}
