# From a tap to a model

The phone supplies the camera, display and processing for the prototype. An everyday object can take the place of a dedicated physical controller while a designer experiments with how a product should respond.

## Following the object

- **Preview.** The camera and the overlay use the same 4:3 image. The app samples the frame on screen when a finger touches it. New video frames drive the updates. Older browsers can use the display refresh loop.
- **Green outline.** For compact objects like earbud cases, the phone compares brightness just inside and outside the rim around the tap. It searches each new frame for that boundary and refines its centre, size and angle. At the edge of the preview, the tracker uses the parts of the rim it can still see. The marker stays in camera coordinates.
- **Handheld motion.** With an outline, the app looks for several patches of desk that moved together since the tap. It subtracts that shift from the design controls and moves the drawing layer with the desk. If too few patches agree, it keeps the last offset. This works best with visible texture and small shifts. Tilt and zoom can still affect the controls.
- **White box.** If the outline is unclear, the app follows a single detail. The tracker compares detail at two sizes and keeps the wider view when it adds contrast. A slightly blurred reference helps match moving objects. It searches near the predicted location and then on both sides of the last position to catch reversals. A wider search rejects distant matches that were already visible in the background. The original reference stays fixed to limit drift.
- **Recovery.** An uncertain match hides the marker and breaks the stroke immediately. A brief miss can recover without cancelling a timed test. A longer gap pauses tracking and cancels the test. The model keeps its shape when the object returns.

This is local image matching. It does not recognise object names or determine their real dimensions. Repeated textures, blur, reflections, sharp turns, strong shadows and camera movement can cause errors.

## Building a real 3D shape

The first tap sets the starting point. Moving sideways and vertically changes a pair of parameters. Each tool starts from the current design, so the user can switch between adjusting size, shaping the profile and inspecting the model. Hold and Resume let the user reposition the physical controller.

The app creates a mesh from rings at different heights, with a base, fluted outer wall, rounded rim and hollow interior. The local renderer projects these triangles with a depth buffer. The STL download uses the same mesh in millimetres. Rotating the view changes the camera angle without changing the exported shape.

## Comparing two physical controls

The slider pointer follows the tracked horizontal position continuously. For a wide case, the app adjusts the travel at selection time so the end levels are reachable with the case in view. The slider uses five levels and a small dead band around each boundary to limit unwanted switching. The phone can play tones and request vibration. The timer includes a half-second hold at the target. Results from the same starting level are compared within the current session. A team can repeat the task in different orders and record failed trials as well as successful ones.

## Next experiments

- Compare the current tracker with on-device segmentation when hands obscure the selected object.
- Test camera motion compensation using the phone’s motion sensors.
- Let a designer bind more than one object to independent controls on the same model.

## Related work

[ARcadia](https://www.microsoft.com/en-us/research/publication/arcadia-a-rapid-prototyping-platform-for-real-time-tangible-interfaces-2/) explored interactive paper prototypes. [DESK](https://github.com/nitkots/DESK) maps everyday objects to desktop actions.
