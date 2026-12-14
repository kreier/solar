#pragma once

#include <Arduino.h>
#include <Wire.h>

#define INA3221_DEFAULT_ADDR 0x40

#define INA3221_REG_CONFIG       0x00
#define INA3221_REG_CH1_SHUNT    0x01
#define INA3221_REG_CH1_BUS      0x02
#define INA3221_REG_CH2_SHUNT    0x03
#define INA3221_REG_CH2_BUS      0x04
#define INA3221_REG_CH3_SHUNT    0x05
#define INA3221_REG_CH3_BUS      0x06
#define INA3221_REG_MANUF_ID     0xFE
#define INA3221_REG_DIE_ID       0xFF
#define INA3221_REG_MASK_ENABLE  0x0F

#define INA3221_AVERAGING_CYCLES 10

struct Ina3221Readings {
    bool present;

    // Channel 1: Solar Panel
    float ch1_solar_v;       // Bus voltage in Volts
    float ch1_solar_ma;      // Current in mA
    float ch1_solar_mw;      // Power in mW (V * mA)

    // Channel 2: Battery / Aux
    float ch2_bat_v;         // Bus voltage in Volts
    float ch2_bat_ma;        // Current in mA
    float ch2_bat_mw;        // Power in mW (V * mA)

    // Channel 3: Load
    float ch3_load_v;        // Bus voltage in Volts
    float ch3_load_ma;       // Current in mA
    float ch3_load_mw;       // Power in mW (V * mA)
    float ch3_load_res_ohm;  // Load resistance (V / I) in Ohms
};

class Ina3221Reader {
private:
    uint8_t _addr;
    float _r_shunt; // in Ohms (typically 0.100 Ohm)
    bool _initialized;

    int16_t readRegister16(uint8_t reg) {
        Wire.beginTransmission(_addr);
        Wire.write(reg);
        if (Wire.endTransmission(false) != 0) {
            return 0;
        }

        if (Wire.requestFrom((int)_addr, 2) != 2) {
            return 0;
        }

        uint8_t msb = Wire.read();
        uint8_t lsb = Wire.read();
        return (int16_t)((msb << 8) | lsb);
    }

    void readChannel(uint8_t busReg, uint8_t shuntReg, float &busV, float &currentMa, float &powerMw) {
        int16_t busRaw = readRegister16(busReg);
        int16_t shuntRaw = readRegister16(shuntReg);

        // Bus voltage: 8 mV per LSB (bits 15:3)
        busV = (busRaw >> 3) * 0.008f;
        if (busV < 0.0f) busV = 0.0f;

        // Shunt voltage: 40 uV (0.04 mV) per LSB (bits 15:3), signed for bidirectional current
        float shuntMv = (shuntRaw >> 3) * 0.040f;
        currentMa = shuntMv / _r_shunt;
        powerMw = busV * currentMa;
    }

public:
    Ina3221Reader() : _addr(INA3221_DEFAULT_ADDR), _r_shunt(0.100f), _initialized(false) {}

    bool begin(uint8_t sdaPin, uint8_t sclPin, uint8_t addr = INA3221_DEFAULT_ADDR, float rShunt = 0.100f) {
        _addr = addr;
        _r_shunt = (rShunt > 0.001f) ? rShunt : 0.100f;

        Wire.begin(sdaPin, sclPin);
        Wire.setClock(100000); // 100 kHz standard I2C

        // Test communication
        Wire.beginTransmission(_addr);
        if (Wire.endTransmission() != 0) {
            _initialized = false;
            return false;
        }

        // Configure INA3221: continuous shunt & bus measurement on all enabled channels
        Wire.beginTransmission(_addr);
        Wire.write(INA3221_REG_CONFIG);
        Wire.write(0x71); // Enable CH1, CH2, CH3, 12-bit / 1.1ms conversion
        Wire.write(0x27); // Shunt and bus continuous
        Wire.endTransmission();

        _initialized = true;
        return true;
    }

    bool isPresent() const {
        return _initialized;
    }

    Ina3221Readings read() {
        Ina3221Readings res;
        memset(&res, 0, sizeof(res));

        if (!_initialized) {
            return res;
        }

        res.present = true;

        float sumCh1V = 0.0f, sumCh1Ma = 0.0f, sumCh1Mw = 0.0f;
        float sumCh2V = 0.0f, sumCh2Ma = 0.0f, sumCh2Mw = 0.0f;
        float sumCh3V = 0.0f, sumCh3Ma = 0.0f, sumCh3Mw = 0.0f;

        // Clear any stale Conversion Ready Flag (CVRF, bit 0) before starting
        readRegister16(INA3221_REG_MASK_ENABLE);

        for (int i = 0; i < INA3221_AVERAGING_CYCLES; i++) {
            // Wait for the next 3-channel conversion cycle (~6.6 ms at 1.1 ms/channel)
            unsigned long waitStart = millis();
            while ((readRegister16(INA3221_REG_MASK_ENABLE) & 0x0001) == 0) {
                if (millis() - waitStart >= 20) {
                    break;
                }
                delay(1);
            }

            float v1 = 0.0f, ma1 = 0.0f, mw1 = 0.0f;
            float v2 = 0.0f, ma2 = 0.0f, mw2 = 0.0f;
            float v3 = 0.0f, ma3 = 0.0f, mw3 = 0.0f;

            readChannel(INA3221_REG_CH1_BUS, INA3221_REG_CH1_SHUNT, v1, ma1, mw1);
            readChannel(INA3221_REG_CH2_BUS, INA3221_REG_CH2_SHUNT, v2, ma2, mw2);
            readChannel(INA3221_REG_CH3_BUS, INA3221_REG_CH3_SHUNT, v3, ma3, mw3);

            sumCh1V += v1; sumCh1Ma += ma1; sumCh1Mw += mw1;
            sumCh2V += v2; sumCh2Ma += ma2; sumCh2Mw += mw2;
            sumCh3V += v3; sumCh3Ma += ma3; sumCh3Mw += mw3;
        }

        const float n = static_cast<float>(INA3221_AVERAGING_CYCLES);
        res.ch1_solar_v  = sumCh1V / n;
        res.ch1_solar_ma = sumCh1Ma / n;
        res.ch1_solar_mw = sumCh1Mw / n;

        res.ch2_bat_v  = sumCh2V / n;
        res.ch2_bat_ma = sumCh2Ma / n;
        res.ch2_bat_mw = sumCh2Mw / n;

        res.ch3_load_v  = sumCh3V / n;
        res.ch3_load_ma = sumCh3Ma / n;
        res.ch3_load_mw = sumCh3Mw / n;

        // Resistance R = V / |I| (Ohms)
        if (fabsf(res.ch3_load_ma) > 0.5f) {
            res.ch3_load_res_ohm = (res.ch3_load_v * 1000.0f) / fabsf(res.ch3_load_ma);
        } else {
            res.ch3_load_res_ohm = 0.0f;
        }

        return res;
    }
};
