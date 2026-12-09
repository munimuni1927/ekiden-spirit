import type { Rng } from '../rng';
import type { ClimateNormal } from '../types/data';
import type { Weather } from '../types/race';

/** 例年の気候から、その日の天気をランダムに決める */
export function rollWeather(climate: ClimateNormal, rng: Rng): Weather {
  const tempC = Math.round(rng.normal(climate.tempC.mean, climate.tempC.sd) * 10) / 10;
  const humidity = Math.round(Math.max(15, Math.min(100, rng.normal(climate.humidity.mean, climate.humidity.sd))));
  const windMs = Math.round(Math.max(0, rng.normal(climate.windMs.mean, climate.windMs.sd)) * 10) / 10;
  const windFromDeg =
    climate.prevailingWindFromDeg !== undefined
      ? (Math.round(rng.normal(climate.prevailingWindFromDeg, 35)) + 360) % 360
      : rng.int(0, 359);
  const rain = rng.chance(climate.rainChance ?? 0.1);
  const sky: Weather['sky'] = rain ? (tempC <= 1 ? 'snow' : 'rain') : rng.chance(0.45) ? 'cloudy' : 'sunny';
  return { tempC, humidity: rain ? Math.max(humidity, 80) : humidity, windMs, windFromDeg, sky };
}

export const SKY_LABELS: Record<Weather['sky'], string> = {
  sunny: '晴れ',
  cloudy: 'くもり',
  rain: '雨',
  snow: '雪',
};
