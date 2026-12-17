package com.mira.camera

import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.annotations.ReactProp

class MiraCameraManager : SimpleViewManager<MiraCameraView>() {
  override fun getName() = "MiraCamera"
  override fun createViewInstance(context: ThemedReactContext) = MiraCameraView(context)
  @ReactProp(name = "active") fun setActive(view: MiraCameraView, value: Boolean) { view.active = value; view.updateCamera() }
  @ReactProp(name = "frontCamera", defaultBoolean = true) fun setFront(view: MiraCameraView, value: Boolean) { if (view.front != value) { view.front = value; view.updateCamera(true) } }
  @ReactProp(name = "fps", defaultInt = 10) fun setFps(view: MiraCameraView, value: Int) { view.fps = value.coerceIn(4, 15) }
  override fun getExportedCustomDirectEventTypeConstants(): MutableMap<String, Any> = mutableMapOf(
    "topLandmarks" to mapOf("registrationName" to "onLandmarks"),
    "topCameraError" to mapOf("registrationName" to "onCameraError")
  )
  override fun onDropViewInstance(view: MiraCameraView) { view.dispose(); super.onDropViewInstance(view) }
}
