import type { MutableLuteParams } from "./types";

/** Evaluate derived rows in sheet order. Mutates and returns `v`. */
export function evaluateDerived(v: MutableLuteParams): MutableLuteParams {
  v.string_nut_x =
    v.body_length + v.string_length * (1 - Math.pow(2, -v.frets_to_body / 12));
  v.string_bridge_x = v.string_nut_x - v.string_length;
  v.string_spread_nut = (v.courses - 1) * v.nut_course_pitch;
  v.string_spread_bridge = (v.courses - 1) * v.bridge_course_pitch;
  v.neck_heel_x = v.body_length - v.neck_heel_inset;
  v.neck_length = v.string_nut_x - v.nut_slot_dx + v.nut_length - v.neck_heel_x;
  v.neck_end_x = v.neck_heel_x + v.neck_length - v.pegbox_depth;
  v.neck_front_x = v.neck_heel_x + v.neck_length;
  v.neck_width_heel =
    v.string_spread_bridge +
    ((v.string_spread_nut - v.string_spread_bridge) *
      (v.neck_heel_x - v.string_bridge_x)) /
      v.string_length +
    v.neck_margin_heel;
  v.neck_width_end =
    v.string_spread_bridge +
    ((v.string_spread_nut - v.string_spread_bridge) *
      (v.neck_end_x - v.string_bridge_x)) /
      v.string_length +
    v.neck_margin_end;
  v.neck_half_heel = v.neck_width_heel / 2;
  v.dovetail_half_heel = (v.neck_width_heel * 37.93) / 78.01;
  v.dovetail_half_shoulder_pos = (v.neck_width_heel * 18.44) / 78.01;
  v.dovetail_half_shoulder_neg = (v.neck_width_heel * 20.19) / 78.01;
  v.neck_half_end = v.neck_width_end / 2;
  v.neck_height_heel = v.neck_width_heel * v.neck_height_ratio_heel;
  v.neck_height_end = v.neck_width_end * v.neck_height_ratio_end;
  v.dowel_z = Math.min(v.dowel_max_z, v.neck_height_end - v.dowel_back_drop);
  v.neck_taper = (v.neck_half_heel - v.neck_half_end) / (v.neck_end_x - v.neck_heel_x);
  v.tongue_half_start = v.neck_half_end;
  v.tongue_half_front = v.neck_half_end - v.neck_taper * v.pegbox_depth;
  v.tongue_height = v.tongue_top_z - v.neck_base_z;
  v.dovetail_shoulder_x = v.neck_heel_x + v.dovetail_length;
  v.dovetail_shoulder_cx = v.dovetail_shoulder_x + v.dovetail_shoulder_radius;
  v.dovetail_cut_x = v.neck_heel_x - 2;
  v.dovetail_cut_outer = v.neck_half_heel + 10;
  v.pegbox_width = Math.max(
    v.neck_width_end * v.pegbox_width_ratio,
    v.pegbox_min_width,
  );
  v.pegbox_length =
    v.peg_hole_bottom_offset +
    (2 * v.courses - 2) * v.peg_hole_pitch +
    v.peg_hole_top_margin;
  v.pegbox_back_x = v.neck_end_x;
  v.pegbox_front_x = v.neck_front_x;
  v.pegbox_bottom_z = v.tongue_top_z;
  v.pegbox_top_z = v.pegbox_bottom_z + v.pegbox_length;
  v.pegbox_half_bottom = v.pegbox_width / 2;
  v.pegbox_half_top = v.pegbox_half_bottom * v.pegbox_top_ratio;
  v.pegbox_slope = (v.pegbox_half_bottom - v.pegbox_half_top) / v.pegbox_length;
  v.pegbox_plate_back_x = v.pegbox_front_x - v.pegbox_depth * v.pegbox_plate_ratio;
  v.pegbox_block_top_z = v.pegbox_bottom_z + v.pegbox_block_height;
  v.pegbox_cap_bottom_z = v.pegbox_top_z - v.pegbox_cap_height;
  v.fretboard_start_x = v.body_length;
  v.fretboard_end_x = v.neck_front_x;
  v.fretboard_top_z = v.neck_base_z;
  v.fretboard_bottom_z = v.neck_base_z - v.fretboard_thickness;
  v.fretboard_half_start =
    v.neck_half_heel -
    v.neck_taper * (v.fretboard_start_x - v.neck_heel_x) -
    v.fretboard_inset;
  v.fretboard_half_end =
    v.neck_half_heel -
    v.neck_taper * (v.fretboard_end_x - v.neck_heel_x) -
    v.fretboard_inset;
  v.nut_treble_y = v.nut_string_offset + ((v.courses - 1) * v.nut_course_pitch) / 2;
  v.nut_front_x = v.fretboard_end_x;
  v.nut_back_x = v.nut_front_x - v.nut_length;
  v.nut_base_z = v.fretboard_bottom_z;
  v.nut_top_z = v.nut_base_z - v.nut_height;
  v.nut_half_back =
    v.fretboard_half_start -
    ((v.fretboard_half_start - v.fretboard_half_end) *
      (v.nut_back_x - v.fretboard_start_x)) /
      (v.fretboard_end_x - v.fretboard_start_x) -
    v.nut_inset;
  v.nut_half_front = v.fretboard_half_end - v.nut_inset;
  v.soundboard_split_x = v.body_length * v.soundboard_split_x_ratio;
  v.soundboard_end_x = v.fretboard_start_x;
  v.soundboard_half = v.body_width / 2;
  v.body_end_widen = Math.max(
    0,
    v.neck_half_heel -
      v.neck_taper * v.neck_heel_inset +
      v.body_end_lip -
      v.soundboard_half * 0.263649,
  );
  v.soundboard_face_z = -v.soundboard_thickness;
  v.bridge_length = v.string_spread_bridge + v.bridge_end_treble + v.bridge_end_bass;
  v.bridge_y = v.bridge_string_offset + (v.bridge_end_treble - v.bridge_end_bass) / 2;
  v.bridge_x = v.string_bridge_x - v.bridge_block_width / 2;
  v.bridge_channel_length = v.bridge_length - 2 * v.bridge_channel_inset;
  v.bridge_treble_y =
    v.bridge_string_offset + ((v.courses - 1) * v.bridge_course_pitch) / 2;
  v.bridge_tail_x = v.bridge_x - v.bridge_block_width / 2;
  v.bridge_neck_x = v.bridge_x + v.bridge_block_width / 2;
  v.bridge_tail_radius =
    (v.bridge_tail_run * v.bridge_tail_run + v.bridge_tail_rise * v.bridge_tail_rise) /
    (2 * v.bridge_tail_rise);
  v.bridge_bass_y = v.bridge_y - v.bridge_length / 2;
  v.bridge_treble_end_y = v.bridge_y + v.bridge_length / 2;
  v.bridge_height_bass =
    v.bridge_height + (v.bridge_height_slope * v.bridge_length) / 2;
  v.bridge_height_treble =
    v.bridge_height - (v.bridge_height_slope * v.bridge_length) / 2;
  v.rose_x = v.body_length * v.rose_x_ratio;
  v.bottom_brace1_x = v.body_length * v.bottom_brace1_x_ratio;
  v.bottom_brace1_y = v.soundboard_half * v.bottom_brace1_y_ratio;
  v.bottom_brace1_length = v.body_width * v.bottom_brace1_length_ratio;
  v.bottom_brace2_x = v.body_length * v.bottom_brace2_x_ratio;
  v.bottom_brace2_y = v.soundboard_half * v.bottom_brace2_y_ratio;
  v.bottom_brace2_length = v.body_width * v.bottom_brace2_length_ratio;
  v.bottom_brace3_x = v.body_length * v.bottom_brace3_x_ratio;
  v.bottom_brace3_y = v.soundboard_half * v.bottom_brace3_y_ratio;
  v.bottom_brace3_length = v.body_length * v.bottom_brace3_length_ratio;
  v.bottom_brace4_x = v.body_length * v.bottom_brace4_x_ratio;
  v.bottom_brace4_y = v.soundboard_half * v.bottom_brace4_y_ratio;
  v.bottom_brace4_length = v.body_width * v.bottom_brace4_length_ratio;
  v.top_brace1_x = v.body_length * v.top_brace1_x_ratio;
  v.top_brace1_y = v.soundboard_half * v.top_brace1_y_ratio;
  v.top_brace1_length = v.body_width * v.top_brace1_length_ratio;
  v.top_brace2_x = v.body_length * v.top_brace2_x_ratio;
  v.top_brace2_y = v.soundboard_half * v.top_brace2_y_ratio;
  v.top_brace2_length = v.body_width * v.top_brace2_length_ratio;
  v.connector_length = v.body_width * v.connector_length_ratio;
  v.bowl_tip_run = (v.body_length * 9.66) / 433.11;
  v.bowl_tip_r = v.soundboard_half * 0.198354 + v.body_end_widen;
  v.bowl_block_x = v.body_length - v.bowl_block_inset;
  v.bowl_split_x = v.soundboard_split_x + v.bowl_split_offset;
  v.bowl_bar1_x = v.body_length * v.bowl_bar1_x_ratio;
  v.bowl_bar2_x = v.soundboard_split_x - 17.08;
  v.bowl_lug_x = v.soundboard_split_x - 1;
  v.strap_post_half_w = v.strap_half_width - v.strap_plate_t - v.strap_neck_r;
  v.strap_post_half_h = v.strap_half_height - v.strap_plate_t - v.strap_neck_r;
  return v;
}
