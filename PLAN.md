# From a tap to a model

The phone supplies the camera, display and processing for the prototype. An everyday object can take the place of a dedicated physical controller while a designer experiments with how a product should respond.

## Following a detail

- **Preview.** The camera and the overlay use the same 4:3 image. The app samples the frame on screen when a finger touches it. New video frames drive the updates. Older browsers can use the display refresh loop.
- **Matching.** The tracker looks near the last motion estimate, compares patterns under different brightness, angle and scale, then searches more widely if needed. The original reference stays fixed to limit drift.
- **Recovery.** When a match is uncertain, input freezes. A very brief miss can recover without interrupting a timed test. A longer gap pauses tracking, cancels the test and breaks the drawing stroke. The model keeps its shape when the object returns.

This is local image matching. It does not recognise object names or determine their real dimensions. Repeated textures, blur, reflections, sharp turns, strong shadows and camera movement can cause errors.

## Building a real 3D shape

The first tap sets the starting point. Moving sideways and vertically changes a pair of parameters. Each tool starts from the current design, so the user can switch between adjusting size, shaping the profile and inspecting the model. Hold and Resume let the user reposition the physical controller.

The app creates a mesh from rings at different heights, with a base, fluted outer wall, rounded rim and hollow interior. The local renderer projects these triangles with a depth buffer. The STL download uses the same mesh in millimetres. Rotating the view changes the camera angle without changing the exported shape.

## Comparing two physical controls

The slider uses five levels and a small dead band around each boundary to limit unwanted switching. The phone can play tones and request vibration. The timer includes a half-second hold at the target. Results from the same starting level are compared within the current session. A team can repeat the task in different orders and record failed trials as well as successful ones.

## Next experiments

- Compare the current tracker with on-device segmentation when hands obscure the selected object.
- Test camera motion compensation using the phone’s motion sensors.
- Let a designer bind more than one object to independent controls on the same model.

## Related work

[ARcadia](https://www.microsoft.com/en-us/research/publication/arcadia-a-rapid-prototyping-platform-for-real-time-tangible-interfaces-2/) explored interactive paper prototypes. [DESK](https://github.com/nitkots/DESK) maps everyday objects to desktop actions.
