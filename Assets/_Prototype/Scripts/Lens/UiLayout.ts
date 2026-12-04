// Small UIKit layout helpers shared by the console and the safety card (P3).
//
// Hosts are authored in the scene and found by name; these helpers attach the
// live UIKit components to them.

import {ElementContent} from "UIKit.lspkg/Scripts/Components/Content/ElementContent"
import {Frame} from "UIKit.lspkg/Scripts/Components/Frame/Frame"
import {FlexItem} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexItem"
import {FlexLayout} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexLayout"
import {FlexAlign, FlexDirection, FlexJustify} from "UIKit.lspkg/Scripts/Components/Layout2D/Flex/FlexTypes"
import {InteractableManipulation} from "InteractionKit.lspkg/Components/Interaction/InteractableManipulation/InteractableManipulation"

import {panelChrome} from "./PanelKit"

/** Depth-first search for a descendant by name. */
export function findChild(root: SceneObject, name: string): SceneObject | null {
  for (let i = 0; i < root.getChildrenCount(); i++) {
    const child = root.getChild(i)
    if (child.name === name) {
      return child
    }
    const hit = findChild(child, name)
    if (hit) {
      return hit
    }
  }
  return null
}

export function flex(obj: SceneObject, direction: FlexDirection, width: number, height: number, gap: number): FlexLayout {
  const f = obj.createComponent(FlexLayout.getTypeName()) as FlexLayout
  f.autoDiscoverItemsOnStart = false
  f.direction = direction
  f.width = width
  f.height = height
  f.justifyContent = FlexJustify.Start
  f.alignItems = FlexAlign.Center
  f.columnGap = gap
  return f
}

/** FlexItem with fixed size; width -1 leaves it to the container's stretch. */
export function item(obj: SceneObject, width: number, height: number): FlexItem {
  const it = obj.createComponent(FlexItem.getTypeName()) as FlexItem
  if (width > 0) {
    it.overrideWidth = width
  }
  it.overrideHeight = height
  it.flexShrink = 0
  return it
}

/**
 * A fixed UIKit Frame (not movable, not scalable, no buttons, no shadow) with
 * the given inner size and margin. Hover on its inner interactables is
 * reported through `onHover`.
 */
export function fixedFrame(
  panel: SceneObject,
  innerW: number,
  innerH: number,
  margin: number,
  onHover: (on: boolean) => void,
  onReady: () => void = () => {},
): Frame {
  // Every panel gets the shared look (UI polish): the shared corner radius and the cue hairline (PanelKit).
  const frame = panel.createComponent(Frame.getTypeName()) as Frame
  frame.autoShowHide = false
  frame.autoScaleContent = false
  frame.allowScaling = false
  frame.allowTranslation = false
  frame.onInitialized.add(() => {
    frame.innerSize = new vec2(innerW, innerH)
    frame.margin = margin
    frame.hasShadow = false
    frame.showCloseButton = false
    frame.showFollowButton = false
    const manip = panel.getComponent(InteractableManipulation.getTypeName()) as InteractableManipulation | null
    if (manip && !isNull(manip)) {
      manip.setCanTranslate(false)
      manip.setCanRotate(false)
      manip.setCanScale(false)
      manip.enabled = false
    }
    const plane = frame.interactionPlane
    if (plane && !isNull(plane)) {
      plane.enabled = false
    }
    for (let i = panel.getChildrenCount() - 1; i >= 0; i--) {
      const child = panel.getChild(i)
      if (!isNull(child) && child.name === "InteractionPlaneColliderRoot") {
        child.enabled = false
      }
    }
    frame.onHoverEnterInnerInteractable.add(() => onHover(true))
    frame.onHoverExitInnerInteractable.add(() => onHover(false))
    panelChrome(panel, frame, innerW + 2 * margin, innerH + 2 * margin)
    onReady()
  })
  return frame
}

/**
 * A UIKit button label in the brand font (Rethink Sans) at a given UIKit text
 * size and weight. ElementContent exposes the font only as an Inspector input
 * (`_font`), so it is set before the text is, which is when ElementContent
 * builds its Text. The weight is applied once that Text exists.
 */
export function brandLabel(owner: BaseScriptComponent, obj: SceneObject, text: string, size: number, font: Font, weight: number): ElementContent {
  const content = obj.createComponent(ElementContent.getTypeName()) as ElementContent
  ;(content as unknown as {_font: Font})._font = font
  content.text = text
  content.textSize = size
  const ev = owner.createEvent("UpdateEvent")
  ev.bind(() => {
    const t = content.textComponent
    if (t && !isNull(t)) {
      t.font = font
      t.weight = weight
      ev.enabled = false
    }
  })
  return content
}

export {FlexAlign, FlexDirection, FlexJustify}
